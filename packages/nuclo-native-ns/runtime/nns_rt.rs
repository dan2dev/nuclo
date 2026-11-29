// nns_rt (Rust): prototype subset for the worked examples. Not the final library.
#![allow(dead_code)]
pub use std::cell::{Cell, RefCell};
use std::fmt;
use std::future::Future;
use std::hash::Hash;
use std::pin::Pin;
pub use std::rc::Rc;
use std::any::Any;
use std::collections::HashMap;
use std::marker::PhantomData;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, OnceLock};
use std::task::{Context, Poll, RawWaker, RawWakerVTable, Waker};

// ---- traps -----------------------------------------------------------------
pub fn trap(message: &str) -> ! {
  eprintln!("trap: {}", message);
  std::process::abort()
}
pub fn nns_assert(condition: bool, message: &str) { if !condition { trap(message) } }

// ---- string: immutable, a copy is O(1) -------------------------------------
/// A literal of the program is `Str::lit`: it points at the text of the binary, so it needs no allocation and a
/// copy needs no count. Any other string is a shared `Rc<str>`, or a shared `Rc<String>` that `append` grows in
/// place while it has one holder (so `s += x` in a loop is linear). Equality, order, and hash are those of the text.
#[derive(Clone)]
pub struct Str(StrRepr);
#[derive(Clone)]
enum StrRepr { Lit(&'static str), Shared(Rc<str>), Buf(Rc<String>) }
impl Str {
  pub const fn lit(s: &'static str) -> Str { Str(StrRepr::Lit(s)) }
  #[inline]
  pub fn as_str(&self) -> &str { match &self.0 { StrRepr::Lit(s) => s, StrRepr::Shared(s) => s, StrRepr::Buf(s) => s } }
  /// `self += s`: in place when this is the one holder of its buffer, else a new buffer with room to grow.
  pub fn append(&mut self, s: &str) {
    if s.is_empty() { return }
    if let StrRepr::Buf(b) = &mut self.0 { if let Some(b) = Rc::get_mut(b) { b.push_str(s); return } }
    let cur = self.as_str();
    let mut b = String::with_capacity((cur.len() + s.len()).max(16) * 2);
    b.push_str(cur);
    b.push_str(s);
    self.0 = StrRepr::Buf(Rc::new(b));
  }
  /// `self += \`...${x}...\``: the template is written at the end of the buffer, in place while this is its one
  /// holder, with no string for the template itself.
  pub fn append_fmt(&mut self, a: fmt::Arguments) {
    if let Some(s) = a.as_str() { return self.append(s) }
    if let StrRepr::Buf(b) = &mut self.0 { if let Some(b) = Rc::get_mut(b) { let _ = fmt::Write::write_fmt(b, a); return } }
    let cur = self.as_str();
    let mut b = String::with_capacity((cur.len() + 16).max(16) * 2);
    b.push_str(cur);
    let _ = fmt::Write::write_fmt(&mut b, a);
    self.0 = StrRepr::Buf(Rc::new(b));
  }
  /// The buffer of this string for a write at its end, with room for `extra` more bytes: in place while this is its
  /// one holder, else a new buffer with the text. For the native code of the std modules (`std:json`).
  pub fn buf_mut(&mut self, extra: usize) -> &mut String {
    let unique = match &mut self.0 { StrRepr::Buf(b) => Rc::get_mut(b).is_some(), _ => false };
    if !unique {
      let cur = self.as_str();
      let mut b = String::with_capacity((cur.len() + extra).max(16) * 2);
      b.push_str(cur);
      self.0 = StrRepr::Buf(Rc::new(b));
    }
    match &mut self.0 { StrRepr::Buf(b) => { let b = Rc::get_mut(b).unwrap(); b.reserve(extra); b }, _ => unreachable!() }
  }
  /// A string over `s` itself, with no copy (and its spare capacity): for a host that gives a request body.
  pub fn from_buf(s: String) -> Str { Str(StrRepr::Buf(Rc::new(s))) }
  /// The text, with no copy when this is the one holder of its buffer (for a host that sends it).
  pub fn into_string(self) -> String {
    match self.0 {
      StrRepr::Buf(b) => Rc::try_unwrap(b).unwrap_or_else(|b| (*b).clone()),
      StrRepr::Lit(s) => s.to_string(),
      StrRepr::Shared(s) => s.to_string(),
    }
  }
  /// A template string (`Str::fmt(format_args!(..))`): written into a buffer that the thread reuses, then one
  /// allocation of the exact size, where `format!` makes a `String` and then copies it.
  pub fn fmt(a: fmt::Arguments) -> Str {
    if let Some(s) = a.as_str() { return Str::lit(s) }
    thread_local! { static SCRATCH: RefCell<String> = const { RefCell::new(String::new()) }; }
    SCRATCH.with(|b| match b.try_borrow_mut() {
      Ok(mut b) => {
        b.clear();
        let _ = fmt::Write::write_fmt(&mut *b, a);
        let s = Str::from(b.as_str());
        if b.capacity() > 1 << 16 { *b = String::new() } // a long string once: the buffer does not keep its size
        s
      }
      Err(_) => Str::from(fmt::format(a)), // a template inside the `Display` of a value of this one
    })
  }
}
impl From<&str> for Str { fn from(s: &str) -> Str { Str(StrRepr::Shared(Rc::from(s))) } }
/// One allocation of the exact size: a string that is kept (a field, a key) holds no spare capacity.
impl From<String> for Str { fn from(s: String) -> Str { Str(StrRepr::Shared(Rc::from(s))) } }
impl std::ops::Deref for Str { type Target = str; fn deref(&self) -> &str { self.as_str() } }
impl fmt::Display for Str { fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { f.write_str(self.as_str()) } }
impl PartialEq for Str { fn eq(&self, o: &Str) -> bool { self.as_str() == o.as_str() } }
impl Eq for Str {}
impl Hash for Str { fn hash<H: std::hash::Hasher>(&self, h: &mut H) { self.as_str().hash(h) } }
impl PartialOrd for Str { fn partial_cmp(&self, o: &Str) -> Option<std::cmp::Ordering> { Some(self.cmp(o)) } }
impl Ord for Str { fn cmp(&self, o: &Str) -> std::cmp::Ordering { self.as_str().cmp(o.as_str()) } }
pub fn concat(a: &Str, b: &Str) -> Str {
  if b.is_empty() { return a.clone() }
  if a.is_empty() { return b.clone() }
  let mut s = String::with_capacity(a.len() + b.len());
  s.push_str(a);
  s.push_str(b);
  Str::from(s)
}
impl List<Str> {
  /// `xs.join(separator)`: one buffer of the exact size.
  pub fn join(&self, separator: &Str) -> Str {
    let n = self.0.iter().map(|x| x.len()).sum::<usize>() + separator.len() * self.0.len().saturating_sub(1);
    let mut s = String::with_capacity(n);
    for (i, x) in self.0.iter().enumerate() { if i > 0 { s.push_str(separator) } s.push_str(x) }
    Str::from(s)
  }
}
/// The ASCII characters, each one a `&'static str` of one byte: a scalar value of `split(s, "")` with no allocation.
const ASCII: &str = "\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e\x0f\x10\x11\x12\x13\x14\x15\x16\x17\x18\x19\x1a\x1b\x1c\x1d\x1e\x1f !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\x7f";
fn char_str(c: char) -> Str {
  if c.is_ascii() { let i = c as usize; return Str::lit(&ASCII[i..i + 1]) }
  Str::from(c.encode_utf8(&mut [0u8; 4]) as &str)
}
pub fn print(text: &Str) { println!("{}", text); }
pub fn split(s: &Str, separator: &Str) -> List<Str> {
  if separator.is_empty() { return List(Rc::new(s.chars().map(char_str).collect())); } // the scalar values
  List(Rc::new(s.split(&**separator).map(Str::from).collect()))
}
/// `s.slice(start, end)`: positions count scalar values; a position out of range is moved into the range.
pub fn str_slice(s: &Str, start: i32, end: Option<i32>) -> Str {
  let ascii = s.is_ascii();
  let at = |n: i32| -> usize {
    if n <= 0 { 0 } else if ascii { (n as usize).min(s.len()) } else { s.char_indices().nth(n as usize).map_or(s.len(), |(i, _)| i) }
  };
  let from = at(start);
  let to = end.map_or(s.len(), at).max(from);
  if from == 0 && to == s.len() { return s.clone(); }
  Str::from(&s[from..to])
}
/// `s.indexOf(part)`: the scalar position of the first `part`, or -1; 0 for the empty part.
pub fn str_index_of(s: &Str, part: &Str) -> i32 {
  match s.find(&**part) { Some(i) => s[..i].chars().count() as i32, None => -1 }
}
pub fn str_trim(s: &Str) -> Str { Str::from(s.trim()) }
pub fn str_lower(s: &Str) -> Str { Str::from(s.to_lowercase()) }
pub fn str_upper(s: &Str) -> Str { Str::from(s.to_uppercase()) }
pub fn str_includes(s: &Str, part: &Str) -> bool { s.contains(&**part) }
pub fn str_starts_with(s: &Str, prefix: &Str) -> bool { s.starts_with(&**prefix) }
pub fn str_ends_with(s: &Str, suffix: &Str) -> bool { s.ends_with(&**suffix) }

// ---- JSON text (std:json) ----------------------------------------------------------
/// `jsonAppendString` of std:json: `s` in quotes, with `"`, `\`, and the control characters escaped as
/// `JSON.stringify` does. The bytes that need no escape go in runs, one copy for each run.
pub fn json_quote_into(out: &mut Str, s: &str) {
  const HEX: &[u8; 16] = b"0123456789abcdef";
  let b = out.buf_mut(s.len() + 2);
  b.push('"');
  let bytes = s.as_bytes();
  let mut start = 0;
  for (i, &c) in bytes.iter().enumerate() {
    let esc: &str = match c {
      b'"' => "\\\"",
      b'\\' => "\\\\",
      b'\n' => "\\n",
      b'\r' => "\\r",
      b'\t' => "\\t",
      8 => "\\b",
      12 => "\\f",
      0..=0x1f => "",
      _ => continue,
    };
    b.push_str(&s[start..i]);
    if esc.is_empty() {
      b.push_str("\\u00");
      b.push(HEX[(c >> 4) as usize] as char);
      b.push(HEX[(c & 15) as usize] as char);
    } else {
      b.push_str(esc);
    }
    start = i + 1;
  }
  b.push_str(&s[start..]);
  b.push('"');
}

// ---- int and long: trap on overflow ------------------------------------------
pub trait Checked: Copy {
  fn c_add(self, o: Self) -> Option<Self>;
  fn c_sub(self, o: Self) -> Option<Self>;
  fn c_mul(self, o: Self) -> Option<Self>;
  fn c_neg(self) -> Option<Self>;
}
macro_rules! checked { ($t:ty) => { impl Checked for $t {
  fn c_add(self, o: Self) -> Option<Self> { self.checked_add(o) }
  fn c_sub(self, o: Self) -> Option<Self> { self.checked_sub(o) }
  fn c_mul(self, o: Self) -> Option<Self> { self.checked_mul(o) }
  fn c_neg(self) -> Option<Self> { self.checked_neg() }
} }; }
checked!(i32);
checked!(i64);
pub fn add<T: Checked>(a: T, b: T) -> T { a.c_add(b).unwrap_or_else(|| trap("int overflow")) }
pub fn sub<T: Checked>(a: T, b: T) -> T { a.c_sub(b).unwrap_or_else(|| trap("int overflow")) }
pub fn mul<T: Checked>(a: T, b: T) -> T { a.c_mul(b).unwrap_or_else(|| trap("int overflow")) }
pub fn neg<T: Checked>(a: T) -> T { a.c_neg().unwrap_or_else(|| trap("int overflow")) }
pub fn to_int_l(x: i64) -> i32 {
  match i32::try_from(x) { Ok(n) => n, Err(_) => trap("toInt: value out of range") }
}
pub fn to_byte(x: i32) -> u8 {
  match u8::try_from(x) { Ok(n) => n, Err(_) => trap("toByte: value out of range") }
}
pub fn to_int(x: f64) -> i32 {
  if !(x > -2147483649.0 && x < 2147483648.0) { trap("toInt: value out of range") }
  x as i32
}

// ---- float to text: the ECMAScript Number::toString format --------------------
pub fn text(x: f64) -> String {
  if x.is_nan() { return "NaN".into(); }
  if x == 0.0 { return "0".into(); }
  if x.is_infinite() { return if x > 0.0 { "Infinity".into() } else { "-Infinity".into() }; }
  let s = format!("{:e}", x.abs()); // the shortest digits that give the same value
  let (mantissa, exponent) = s.split_once('e').unwrap();
  let digits: String = mantissa.chars().filter(|c| *c != '.').collect();
  let k = digits.len() as i32;
  let n = exponent.parse::<i32>().unwrap() + 1;
  let body = if k <= n && n <= 21 {
    format!("{}{}", digits, "0".repeat((n - k) as usize))
  } else if 0 < n && n <= 21 {
    format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
  } else if -6 < n && n <= 0 {
    format!("0.{}{}", "0".repeat((-n) as usize), digits)
  } else {
    let e = n - 1;
    let sign = if e < 0 { "-" } else { "+" };
    if k == 1 { format!("{}e{}{}", digits, sign, e.abs()) }
    else { format!("{}.{}e{}{}", &digits[..1], &digits[1..], sign, e.abs()) }
  };
  if x < 0.0 { format!("-{}", body) } else { body }
}

// ---- list: an Rc buffer with copy on write --------------------------------------
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct List<T>(Rc<Vec<T>>);
impl<T, const N: usize> From<[T; N]> for List<T> { fn from(a: [T; N]) -> List<T> { List(Rc::new(Vec::from(a))) } }
impl<T> From<Vec<T>> for List<T> { fn from(v: Vec<T>) -> List<T> { List(Rc::new(v)) } }
impl<T: Clone> List<T> {
  pub fn new() -> List<T> { List(Rc::new(Vec::new())) }
  pub fn len(&self) -> i32 { self.0.len() as i32 }
  fn check(&self, i: i32) -> usize {
    if i < 0 || i >= self.len() { trap("index out of range") }
    i as usize
  }
  pub fn at(&self, i: i32) -> &T { &self.0[self.check(i)] }
  /// The element itself. Copies the buffer first when a second holder exists.
  pub fn at_mut(&mut self, i: i32) -> &mut T { let i = self.check(i); &mut Rc::make_mut(&mut self.0)[i] }
  pub fn get(&self, i: i32) -> Option<T> { if i < 0 { None } else { self.0.get(i as usize).cloned() } }
  pub fn set_at(&mut self, i: i32, v: T) { *self.at_mut(i) = v; }
  pub fn extend(&mut self, other: &List<T>) { Rc::make_mut(&mut self.0).extend(other.0.iter().cloned()); }
  pub fn push(&mut self, v: T) { Rc::make_mut(&mut self.0).push(v); }
  pub fn pop(&mut self) -> Option<T> { Rc::make_mut(&mut self.0).pop() }
  pub fn iter(&self) -> std::slice::Iter<'_, T> { self.0.iter() }
  pub fn map<U>(&self, f: impl FnMut(&T) -> U) -> List<U> { List(Rc::new(self.0.iter().map(f).collect())) }
  pub fn filter(&self, keep: impl Fn(&T) -> bool) -> List<T> { List(Rc::new(self.0.iter().filter(|x| keep(x)).cloned().collect())) }
  pub fn concat(&self, other: &List<T>) -> List<T> {
    if other.0.is_empty() { return self.clone() }
    if self.0.is_empty() { return other.clone() }
    let mut v = Vec::with_capacity(self.0.len() + other.0.len());
    v.extend(self.0.iter().cloned());
    v.extend(other.0.iter().cloned());
    List(Rc::new(v))
  }
  pub fn insert(&mut self, i: i32, v: T) { if i < 0 || i > self.len() { trap("index out of range") } Rc::make_mut(&mut self.0).insert(i as usize, v); }
  pub fn remove_at(&mut self, i: i32) -> T { let i = self.check(i); Rc::make_mut(&mut self.0).remove(i) }
  /// A shared buffer is not copied to be emptied.
  pub fn clear(&mut self) { match Rc::get_mut(&mut self.0) { Some(v) => v.clear(), None => self.0 = Rc::new(Vec::new()) } }
  /// `xs.slice(start, end)`: positions out of range are moved into the range.
  pub fn slice(&self, start: i32, end: Option<i32>) -> List<T> {
    let n = self.0.len();
    let to = end.map_or(n, |e| (e.max(0) as usize).min(n));
    let from = (start.max(0) as usize).min(to);
    List(Rc::new(self.0[from..to].to_vec()))
  }
  pub fn reverse(&mut self) { Rc::make_mut(&mut self.0).reverse(); }
  // The prelude methods that take a function, with a closure over `&T` (no copy of an element for each call).
  pub fn find(&self, keep: impl Fn(&T) -> bool) -> Option<T> { self.0.iter().find(|x| keep(x)).cloned() }
  pub fn find_index(&self, keep: impl Fn(&T) -> bool) -> i32 { self.0.iter().position(|x| keep(x)).map_or(-1, |i| i as i32) }
  pub fn some(&self, keep: impl Fn(&T) -> bool) -> bool { self.0.iter().any(|x| keep(x)) }
  pub fn every(&self, keep: impl Fn(&T) -> bool) -> bool { self.0.iter().all(|x| keep(x)) }
  pub fn reduce<U>(&self, start: U, f: impl Fn(&U, &T) -> U) -> U { let mut acc = start; for x in self.0.iter() { acc = f(&acc, x) } acc }
  pub fn flat_map<U: Clone>(&self, f: impl Fn(&T) -> List<U>) -> List<U> {
    let mut out = Vec::new();
    for x in self.0.iter() { out.extend(f(x).0.iter().cloned()) }
    List(Rc::new(out))
  }
  pub fn to_sorted(&self, less: impl Fn(&T, &T) -> bool) -> List<T> { let mut out = self.clone(); out.sort(less); out }
  pub fn to_reversed(&self) -> List<T> { List(Rc::new(self.0.iter().rev().cloned().collect())) }
  /// In place and stable.
  pub fn sort(&mut self, less: impl Fn(&T, &T) -> bool) {
    Rc::make_mut(&mut self.0).sort_by(|a, b| {
      if less(a, b) { std::cmp::Ordering::Less } else if less(b, a) { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Equal }
    });
  }
}

// ---- Map and Set: insertion order, a hash index for O(1) lookups --------------
/// The entries in insertion order, and where each key is in them. A copy shares both until a change (copy on write).
/// A removed entry leaves a hole (`None`, `dead` of them); when holes are half of the entries, the entries close up.
/// So a removal is O(1) amortized, not a shift of the entries after it.
#[derive(Clone)]
struct Table<K, E> { entries: Vec<Option<E>>, index: HashMap<K, usize>, dead: usize }
impl<K: Eq + Hash, E> Table<K, E> {
  fn new() -> Self { Table { entries: Vec::new(), index: HashMap::new(), dead: 0 } }
  fn len(&self) -> usize { self.entries.len() - self.dead }
  fn iter(&self) -> impl Iterator<Item = &E> { self.entries.iter().flatten() }
  /// The entry at `i`, a place that the index gives (never a hole).
  fn at(&self, i: usize) -> &E { self.entries[i].as_ref().expect("a live entry") }
  fn at_mut(&mut self, i: usize) -> &mut E { self.entries[i].as_mut().expect("a live entry") }
  fn push(&mut self, k: K, e: E) { self.index.insert(k, self.entries.len()); self.entries.push(Some(e)) }
  /// Removes the entry of `k`, if any. `key`: the key of an entry.
  fn remove(&mut self, k: &K, key: impl Fn(&E) -> &K) -> bool {
    let Some(i) = self.index.remove(k) else { return false };
    self.entries[i] = None;
    self.dead += 1;
    if self.index.is_empty() { self.entries.clear(); self.dead = 0 }
    else if self.dead * 2 > self.entries.len() {
      self.entries.retain(Option::is_some);
      self.dead = 0;
      for (j, e) in self.entries.iter().enumerate() { *self.index.get_mut(key(e.as_ref().unwrap())).unwrap() = j }
    }
    true
  }
}
#[derive(Clone)]
pub struct Map<K, V>(Rc<Table<K, (K, V)>>);
impl<K, V, const N: usize> From<[(K, V); N]> for Map<K, V> where K: Clone + Eq + Hash, V: Clone {
  fn from(a: [(K, V); N]) -> Map<K, V> { let mut m = Map::new(); for (k, v) in a { m.set(k, v); } m }
}
impl<K: Eq + Hash, V: PartialEq> PartialEq for Map<K, V> {
  fn eq(&self, o: &Self) -> bool {
    Rc::ptr_eq(&self.0, &o.0)
      || (self.0.len() == o.0.len() && self.0.iter().all(|e| o.0.index.get(&e.0).is_some_and(|&i| o.0.at(i).1 == e.1)))
  }
}
impl<K: Clone + Eq + Hash, V: Clone> Map<K, V> {
  pub fn new() -> Map<K, V> { Map(Rc::new(Table::new())) }
  /// For native code: entries whose keys are already distinct (a header map, a database object). No check.
  pub fn from_unique(entries: Vec<(K, V)>) -> Map<K, V> {
    let index = entries.iter().enumerate().map(|(i, e)| (e.0.clone(), i)).collect();
    Map(Rc::new(Table { entries: entries.into_iter().map(Some).collect(), index, dead: 0 }))
  }
  /// The entries, in insertion order.
  pub fn iter(&self) -> impl Iterator<Item = (&K, &V)> { self.0.iter().map(|e| (&e.0, &e.1)) }
  pub fn get(&self, k: &K) -> Option<V> { self.0.index.get(k).map(|&i| self.0.at(i).1.clone()) }
  pub fn set(&mut self, k: K, v: V) {
    let t = Rc::make_mut(&mut self.0);
    match t.index.get(&k) {
      Some(&i) => t.at_mut(i).1 = v,
      None => t.push(k.clone(), (k, v)),
    }
  }
  pub fn delete(&mut self, k: &K) -> bool {
    if !self.0.index.contains_key(k) { return false }
    Rc::make_mut(&mut self.0).remove(k, |e| &e.0)
  }
  pub fn has(&self, k: &K) -> bool { self.0.index.contains_key(k) }
  /// The value of `k` for a change in place, or `None`.
  pub fn get_mut(&mut self, k: &K) -> Option<&mut V> {
    let i = *self.0.index.get(k)?;
    Some(&mut Rc::make_mut(&mut self.0).at_mut(i).1)
  }
  /// The value of `k` for a change in place (`m[k].n = 1`, `&m[k]`). Traps when the key is not in the map.
  pub fn at_mut(&mut self, k: &K) -> &mut V { match self.get_mut(k) { Some(v) => v, None => trap("key not found") } }
  pub fn len(&self) -> i32 { self.0.len() as i32 }
  pub fn keys(&self) -> List<K> { List(Rc::new(self.0.iter().map(|e| e.0.clone()).collect())) }
  pub fn values(&self) -> List<V> { List(Rc::new(self.0.iter().map(|e| e.1.clone()).collect())) }
}
#[derive(Clone)]
pub struct Set<T>(Rc<Table<T, T>>);
impl<T: Eq + Hash> PartialEq for Set<T> {
  fn eq(&self, o: &Self) -> bool { Rc::ptr_eq(&self.0, &o.0) || (self.0.len() == o.0.len() && self.0.iter().all(|x| o.0.index.contains_key(x))) }
}
impl<T: Eq + Hash> Set<T> {
  pub fn len(&self) -> i32 { self.0.len() as i32 }
  /// The values, in insertion order.
  pub fn iter(&self) -> impl Iterator<Item = &T> { self.0.iter() }
}
impl<T: Clone + Eq + Hash> Set<T> {
  pub fn from(xs: List<T>) -> Set<T> { let mut s = Set(Rc::new(Table::new())); for x in xs.iter() { s.add(x.clone()); } s }
  pub fn has(&self, v: &T) -> bool { self.0.index.contains_key(v) }
  pub fn add(&mut self, v: T) {
    if !self.has(&v) { Rc::make_mut(&mut self.0).push(v.clone(), v) }
  }
  pub fn delete(&mut self, v: &T) -> bool {
    if !self.has(v) { return false }
    Rc::make_mut(&mut self.0).remove(v, |x| x)
  }
}

// ---- defer: a guard that runs its block when it is dropped ---------------------
pub struct Defer<F: FnOnce()>(Option<F>);
impl<F: FnOnce()> Defer<F> { pub fn new(f: F) -> Defer<F> { Defer(Some(f)) } }
impl<F: FnOnce()> Drop for Defer<F> { fn drop(&mut self) { if let Some(f) = self.0.take() { f() } } }

// ---- async: one executor for each thread. It sleeps when no task can run, and another thread wakes it. ----------
// Each task has its own waker: a wake puts the task in the queue of its executor, and a turn polls only the tasks of
// the queue (no poll of the tasks that wait). A waker is two numbers in its pointer, the executor and the task, so it
// allocates nothing. The futures of the runtime keep the waker of the task that waits.
pub type BoxFuture<T> = Pin<Box<dyn Future<Output = T>>>;
type Job = Box<dyn FnOnce() + Send>;
/// What wakes an executor: the flag that it reads before it sleeps, and the tasks that can go on.
struct Signal { woken: AtomicBool, queue: std::sync::Mutex<Queue> }
/// `queued[id]`: the task is in `ready`, so a second wake adds nothing.
#[derive(Default)]
struct Queue { ready: Vec<usize>, queued: Vec<bool> }
impl Signal { fn new() -> Arc<Signal> { Arc::new(Signal { woken: AtomicBool::new(true), queue: std::sync::Mutex::new(Queue::default()) }) } }
/// The address of a thread: the inbox of its executor. A job that another thread sends runs on the thread of the port.
/// One `Arc`: a copy is one count.
#[derive(Clone)]
pub struct Port(Arc<PortInner>);
pub struct PortInner { tx: mpsc::Sender<Job>, thread: std::thread::Thread, sig: Arc<Signal> }
impl std::ops::Deref for Port { type Target = PortInner; fn deref(&self) -> &PortInner { &self.0 } }
impl Port {
  fn new(tx: mpsc::Sender<Job>, thread: std::thread::Thread, sig: Arc<Signal>) -> Port { Port(Arc::new(PortInner { tx, thread, sig })) }
  fn send(&self, job: Job) { let _ = self.tx.send(job); self.wake(); }
  /// A thread that is already woken is not unparked again. The host hook is for the main port only: a host runs
  /// `pump` on its own loop for the main thread, and a wake of a worker thread is no work for it.
  fn wake(&self) {
    let was = self.sig.woken.swap(true, Ordering::SeqCst);
    if let (Some(hook), Some(main)) = (HOST_WAKE.get(), MAIN.get()) { if Arc::ptr_eq(&main.sig, &self.sig) { hook() } }
    if !was { self.thread.unpark() }
  }
  /// The task `id` of this executor can go on.
  fn ready(&self, id: usize) {
    {
      let mut q = self.sig.queue.lock().unwrap();
      if q.queued.len() <= id { q.queued.resize(id + 1, false) }
      if q.queued[id] { return }
      q.queued[id] = true;
      q.ready.push(id);
    }
    self.wake();
  }
}
/// The executors that a waker can name, by number. A thread that ends frees its number; a waker of it then wakes nothing.
static EXECUTORS: std::sync::RwLock<Vec<Option<Port>>> = std::sync::RwLock::new(Vec::new());
const HALF: u32 = usize::BITS / 2;
fn waker_of(exec: usize, id: usize) -> Waker {
  // Safety: the vtable functions read the two numbers and touch no memory through the pointer.
  unsafe { Waker::from_raw(RawWaker::new(((exec << HALF) | id) as *const (), &TASK_WAKER)) }
}
static TASK_WAKER: RawWakerVTable = RawWakerVTable::new(
  |p| RawWaker::new(p, &TASK_WAKER),
  |p| wake_task(p as usize),
  |p| wake_task(p as usize),
  |_| {},
);
fn wake_task(data: usize) {
  let port = EXECUTORS.read().unwrap().get(data >> HALF).and_then(|p| p.clone());
  if let Some(port) = port { port.ready(data & ((1 << HALF) - 1)) }
}
struct Exec { port: Port, rx: mpsc::Receiver<Job>, number: usize }
impl Exec {
  fn new(tx: mpsc::Sender<Job>, rx: mpsc::Receiver<Job>, sig: Arc<Signal>) -> Rc<Exec> {
    let port = Port::new(tx, std::thread::current(), sig);
    let mut all = EXECUTORS.write().unwrap();
    let number = all.iter().position(|p| p.is_none()).unwrap_or(all.len());
    if number == all.len() { all.push(None) }
    all[number] = Some(port.clone());
    Rc::new(Exec { port, rx, number })
  }
}
impl Drop for Exec { fn drop(&mut self) { if let Ok(mut all) = EXECUTORS.write() { all[self.number] = None } } }
/// The tasks of a thread, by id. A free id is used again. `live`: the tasks that are not done.
struct Tasks { slots: Vec<Option<Box<dyn Turn>>>, free: Vec<usize>, live: usize }
thread_local! {
  static EXEC: RefCell<Option<Rc<Exec>>> = RefCell::new(None);
  static TASKS: RefCell<Tasks> = RefCell::new(Tasks { slots: Vec::new(), free: Vec::new(), live: 0 });
  /// The buffer of the queue for the next turn: a turn allocates nothing.
  static SPARE: RefCell<Vec<usize>> = RefCell::new(Vec::new());
}
/// The executor of this thread, made at its first use.
fn exec() -> Rc<Exec> {
  EXEC.with(|e| e.borrow_mut().get_or_insert_with(|| {
    let (tx, rx) = mpsc::channel();
    Exec::new(tx, rx, Signal::new())
  }).clone())
}

struct TaskState<T> { result: RefCell<Option<T>>, done: Cell<bool>, cancelled: Cell<bool>, waiters: RefCell<Vec<Waker>>, own: RefCell<Option<Waker>> }
impl<T> TaskState<T> {
  /// The tasks that wait for this one can go on.
  /// Also drops the waker of the task itself: a handle of a task that is done holds only its result.
  fn finish(&self) {
    self.own.borrow_mut().take();
    for w in std::mem::take(&mut *self.waiters.borrow_mut()) { w.wake() }
  }
}
pub struct Task<T>(Rc<TaskState<T>>);
impl<T> Clone for Task<T> { fn clone(&self) -> Task<T> { Task(self.0.clone()) } }
impl<T: Clone> Task<T> {
  /// The next turn drops the future of the task (its open `defer` blocks run); a `join` gives `None`.
  pub fn cancel(&self) {
    if self.0.done.get() || self.0.cancelled.replace(true) { return }
    if let Some(w) = self.0.own.borrow().as_ref() { w.wake_by_ref() }
    self.0.finish();
  }
  pub fn join(&self) -> Join<T> { Join(self.0.clone()) }
}
pub struct Join<T>(Rc<TaskState<T>>);
impl<T: Clone> Future for Join<T> {
  type Output = Option<T>;
  fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<T>> {
    if self.0.cancelled.get() { return Poll::Ready(None) }
    if self.0.done.get() { return Poll::Ready(self.0.result.borrow().clone()) }
    let mut ws = self.0.waiters.borrow_mut();
    if !ws.iter().any(|w| w.will_wake(cx.waker())) { ws.push(cx.waker().clone()) }
    Poll::Pending
  }
}
trait Turn { fn turn(&mut self, cx: &mut Context<'_>) -> bool; }
struct Slot<T> { state: Rc<TaskState<T>>, future: Option<BoxFuture<T>> }
impl<T> Turn for Slot<T> {
  fn turn(&mut self, cx: &mut Context<'_>) -> bool {
    if self.state.cancelled.get() { self.future = None; return true; } // the drop runs the open defer blocks
    match self.future.as_mut().unwrap().as_mut().poll(cx) {
      Poll::Ready(v) => { *self.state.result.borrow_mut() = Some(v); self.state.done.set(true); self.future = None; self.state.finish(); true }
      Poll::Pending => false,
    }
  }
}
/// The task starts later, after the current code waits or returns.
pub fn spawn<T: 'static>(future: impl Future<Output = T> + 'static) -> Task<T> {
  let state = Rc::new(TaskState { result: RefCell::new(None), done: Cell::new(false), cancelled: Cell::new(false), waiters: RefCell::new(Vec::new()), own: RefCell::new(None) });
  let slot: Box<dyn Turn> = Box::new(Slot { state: state.clone(), future: Some(Box::pin(future)) });
  let ex = exec();
  let id = TASKS.with(|t| {
    let mut t = t.borrow_mut();
    let id = t.free.pop().unwrap_or(t.slots.len());
    if id == t.slots.len() { t.slots.push(None) }
    t.slots[id] = Some(slot);
    t.live += 1;
    id
  });
  ex.port.ready(id);
  *state.own.borrow_mut() = Some(waker_of(ex.number, id));
  Task(state)
}
/// Runs the jobs that other threads sent, then each task of the queue one time. True when no task is left.
fn turn(ex: &Exec) -> bool {
  ex.port.sig.woken.store(false, Ordering::SeqCst);
  while let Ok(job) = ex.rx.try_recv() { job() }
  let mut ready = SPARE.with(|b| std::mem::take(&mut *b.borrow_mut()));
  {
    // A wake while a task of this turn runs puts it in the queue of the next turn.
    let mut q = ex.port.sig.queue.lock().unwrap();
    std::mem::swap(&mut q.ready, &mut ready);
    for &id in &ready { q.queued[id] = false }
  }
  for &id in &ready {
    // Out of the table while it runs: the task can spawn others.
    let Some(mut task) = TASKS.with(|t| t.borrow_mut().slots.get_mut(id).and_then(|s| s.take())) else { continue };
    let waker = waker_of(ex.number, id);
    let done = task.turn(&mut Context::from_waker(&waker));
    TASKS.with(|t| {
      let mut t = t.borrow_mut();
      if done { t.free.push(id); t.live -= 1 } else { t.slots[id] = Some(task) }
    });
  }
  ready.clear();
  SPARE.with(|b| *b.borrow_mut() = ready);
  TASKS.with(|t| t.borrow().live == 0)
}
/// Runs the executor of this thread until `done` is true after a turn. With nothing to do, the thread sleeps.
fn run_until(done: impl Fn(bool) -> bool) {
  let ex = exec();
  loop {
    let empty = turn(&ex);
    if done(empty) { break; }
    if !ex.port.sig.woken.load(Ordering::SeqCst) { std::thread::park(); }
  }
}
static MAIN: OnceLock<Port> = OnceLock::new();
static HOST_WAKE: OnceLock<fn()> = OnceLock::new();
/// The entry point of a program with an async `main`: the main thread runs its tasks until all are done.
pub fn run(main: impl Future<Output = ()> + 'static) {
  let _ = MAIN.set(exec().port.clone());
  let main = spawn(main);
  run_until(|empty| empty && main.0.done.get());
}
/// For a host with its own loop on the main thread (a user interface): `wake` is called, on any thread, when the main
/// thread has work; the host then calls `pump` on the main thread. Call this one time, on the main thread.
pub fn on_main_wake(wake: fn()) {
  let _ = MAIN.set(exec().port.clone());
  let _ = HOST_WAKE.set(wake);
}
/// Runs what is ready on this thread, and returns: one turn of the executor, for a host with its own loop.
pub fn pump() { let ex = exec(); while { turn(&ex); ex.port.sig.woken.load(Ordering::SeqCst) } {} }
/// A future that is not complete at its first poll: an extern operation that is pending.
pub struct Later<T>(Option<T>, bool);
pub fn later<T>(v: T) -> Later<T> { Later(Some(v), false) }
impl<T: Unpin> Future for Later<T> {
  type Output = T;
  fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<T> {
    if self.1 { Poll::Ready(self.0.take().unwrap()) } else { self.1 = true; cx.waker().wake_by_ref(); Poll::Pending }
  }
}

// ---- timers: one thread for all of them; a due timer wakes the executor of the task that waits -----------------
struct Timer { due: std::time::Instant, fired: Arc<AtomicBool>, waker: Waker }
impl PartialEq for Timer { fn eq(&self, o: &Timer) -> bool { self.due == o.due } }
impl Eq for Timer {}
impl PartialOrd for Timer { fn partial_cmp(&self, o: &Timer) -> Option<std::cmp::Ordering> { Some(self.cmp(o)) } }
impl Ord for Timer { fn cmp(&self, o: &Timer) -> std::cmp::Ordering { o.due.cmp(&self.due) } } // the heap gives the earliest first
static TIMERS: OnceLock<(std::sync::Mutex<std::collections::BinaryHeap<Timer>>, std::sync::Condvar)> = OnceLock::new();
fn timers() -> &'static (std::sync::Mutex<std::collections::BinaryHeap<Timer>>, std::sync::Condvar) {
  static STARTED: std::sync::Once = std::sync::Once::new();
  let t = TIMERS.get_or_init(|| (std::sync::Mutex::new(std::collections::BinaryHeap::new()), std::sync::Condvar::new()));
  STARTED.call_once(|| {
    std::thread::spawn(|| {
      let (heap, cv) = TIMERS.get().unwrap();
      let mut h = heap.lock().unwrap();
      loop {
        let now = std::time::Instant::now();
        // A `Sleep` that was dropped (a cancelled task) marked its timer: no wake.
        while h.peek().map_or(false, |t| t.due <= now) { let t = h.pop().unwrap(); if !t.fired.swap(true, Ordering::SeqCst) { t.waker.wake() } }
        h = match h.peek().map(|t| t.due - now) { Some(d) => cv.wait_timeout(h, d).unwrap().0, None => cv.wait(h).unwrap() };
      }
    });
  });
  t
}
/// `sleep` of std:time: done after `ms` milliseconds (0 or less: at the next turn). A cancelled task drops it; the
/// timer then fires with no effect. A timer does not keep the program alive: `run` ends when the main task ends.
pub struct Sleep { due: std::time::Instant, fired: Option<Arc<AtomicBool>>, zero: bool }
pub fn sleep_ms(ms: i32) -> Sleep { Sleep { due: std::time::Instant::now() + std::time::Duration::from_millis(ms.max(0) as u64), fired: None, zero: ms <= 0 } }
impl Future for Sleep {
  type Output = ();
  fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
    if let Some(f) = &self.fired { return if f.load(Ordering::SeqCst) { Poll::Ready(()) } else { Poll::Pending } }
    if self.due <= std::time::Instant::now() && !self.zero { return Poll::Ready(()) } // a wait of 0 goes through the timer: the other tasks run first
    let fired = Arc::new(AtomicBool::new(false));
    let (heap, cv) = timers();
    heap.lock().unwrap().push(Timer { due: self.due, fired: fired.clone(), waker: cx.waker().clone() });
    cv.notify_one();
    self.fired = Some(fired);
    Poll::Pending
  }
}
impl Drop for Sleep { fn drop(&mut self) { if let Some(f) = &self.fired { f.store(true, Ordering::SeqCst) } } }
/// The monotonic clock of std:time: nanoseconds since the first call in this process.
pub fn monotonic_ns() -> i64 {
  static START: OnceLock<std::time::Instant> = OnceLock::new();
  START.get_or_init(std::time::Instant::now).elapsed().as_nanos() as i64
}

/// The offset from UTC of the host's time zone at `ms`, in minutes (std:time `localOffsetMinutes`): `tm_gmtoff` of
/// `localtime_r`, which reads TZ and /etc/localtime.
#[cfg(unix)]
pub fn local_offset_min(ms: i64) -> i64 {
  // struct tm of macOS, glibc, musl, and bionic: nine ints, then tm_gmtoff and tm_zone.
  #[repr(C)]
  struct Tm { f: [std::ffi::c_int; 9], gmtoff: std::ffi::c_long, zone: *const std::ffi::c_char }
  unsafe extern "C" { fn localtime_r(t: *const i64, out: *mut Tm) -> *mut Tm; fn tzset(); }
  static SET: OnceLock<()> = OnceLock::new();
  SET.get_or_init(|| unsafe { tzset() });
  let t = ms.div_euclid(1000);
  let mut tm = Tm { f: [0; 9], gmtoff: 0, zone: std::ptr::null() };
  if unsafe { localtime_r(&t, &mut tm) }.is_null() { return 0 }
  tm.gmtoff as i64 / 60
}
// ponytail: UTC on Windows; GetDynamicTimeZoneInformation when a Rust client runs there.
#[cfg(not(unix))]
pub fn local_offset_min(_ms: i64) -> i64 { 0 }
/// The IANA name of the host's time zone (std:time `localZone`): TZ, else the target of /etc/localtime, else "".
pub fn host_zone_name() -> Str {
  if let Ok(tz) = std::env::var("TZ") { let tz = tz.trim_start_matches(':'); if !tz.is_empty() && !tz.starts_with('/') { return Str::from(tz) } }
  std::fs::read_link("/etc/localtime").ok()
    .and_then(|p| p.to_str().and_then(|s| s.split("zoneinfo/").nth(1)).map(Str::from))
    .unwrap_or_else(|| Str::lit(""))
}

// ---- workers: each one is a thread, with its own top-level values (`thread_local!`) and its own executor ---------
/** A deep copy that shares no `Rc` with the original: a value that goes to another thread. */
pub trait Detach {
  fn detach(&self) -> Self;
  /// A value that this one holder gives away (the result of a call on another thread): each part that nothing else
  /// holds (an `Rc` with one count) goes as it is, with no copy; a part that is still shared is a `detach` copy.
  fn detach_owned(self) -> Self where Self: Sized { self.detach() }
}
macro_rules! detach_copy { ($($t:ty),*) => { $(impl Detach for $t { #[inline] fn detach(&self) -> $t { *self } })* } }
detach_copy!(i32, i64, f64, u8, bool, ());
impl Detach for Str {
  fn detach(&self) -> Str { match &self.0 { StrRepr::Lit(s) => Str::lit(s), _ => Str::from(self.as_str()) } }
  fn detach_owned(mut self) -> Str {
    let alone = match &mut self.0 { StrRepr::Lit(_) => true, StrRepr::Shared(s) => Rc::get_mut(s).is_some(), StrRepr::Buf(b) => Rc::get_mut(b).is_some() };
    if alone { self } else { self.detach() }
  }
}
impl<T: Detach> Detach for List<T> {
  fn detach(&self) -> List<T> { List(Rc::new(self.0.iter().map(|x| x.detach()).collect())) }
  fn detach_owned(mut self) -> List<T> {
    let Some(v) = Rc::get_mut(&mut self.0) else { return self.detach() };
    *v = std::mem::take(v).into_iter().map(Detach::detach_owned).collect(); // in the same buffer
    self
  }
}
impl<K: Detach + Clone + Eq + Hash, V: Detach + Clone> Detach for Map<K, V> {
  fn detach(&self) -> Map<K, V> { Map::from_unique(self.0.iter().map(|(k, v)| (k.detach(), v.detach())).collect()) }
}
impl<T: Detach + Clone + Eq + Hash> Detach for Set<T> {
  fn detach(&self) -> Set<T> { let mut s = Set(Rc::new(Table::new())); for x in self.0.iter() { s.add(x.detach()) } s }
}
impl<T: Detach> Detach for Option<T> {
  fn detach(&self) -> Option<T> { self.as_ref().map(|x| x.detach()) }
  fn detach_owned(self) -> Option<T> { self.map(Detach::detach_owned) }
}
impl<T: Detach, E: Detach> Detach for Result<T, E> {
  fn detach(&self) -> Result<T, E> { match self { Ok(v) => Ok(v.detach()), Err(e) => Err(e.detach()) } }
  fn detach_owned(self) -> Result<T, E> { match self { Ok(v) => Ok(v.detach_owned()), Err(e) => Err(e.detach_owned()) } }
}
/// A value that moves to another thread. Sound only for a value that nothing else holds: a `detach` copy.
pub struct Sendable<T>(T);
unsafe impl<T> Send for Sendable<T> {}
impl<T> Sendable<T> {
  #[inline] pub fn new(v: T) -> Sendable<T> { Sendable(v) }
  #[inline] pub fn into_inner(self) -> T { self.0 }
}
thread_local! {
  static WORKER_ARGS: RefCell<Vec<Box<dyn Any>>> = RefCell::new(Vec::new());
  /// The worker of this thread was stopped: its thread ends when its tasks are done.
  static STOP: Cell<bool> = Cell::new(false);
  /// The calls of other threads that run on this one and are not done: a stopped worker ends when there is none.
  static IN_FLIGHT: Cell<usize> = Cell::new(0);
  /// The results of the calls that this thread made on other threads, until the task that waits reads them.
  static REPLIES: RefCell<HashMap<u64, (Option<Box<dyn Any>>, Option<Waker>)>> = RefCell::new(HashMap::new());
  static NEXT_CALL: Cell<u64> = Cell::new(0);
}
/// A parameter of a new worker: the thread reads it with `worker_arg` at the first use of the parameter.
pub fn worker_param<T: Detach + 'static>(v: &T) -> Sendable<Box<dyn Any>> { Sendable(Box::new(v.detach())) }
pub fn worker_arg<T: Clone + 'static>(i: usize) -> T {
  WORKER_ARGS.with(|a| a.borrow()[i].downcast_ref::<T>().expect("a parameter of the worker").clone())
}
impl Port {
  /// Runs `f` as a task of the thread of this port, and gives its result to the task that waits on this thread.
  /// `f` gets its values as `detach` copies and gives one back.
  fn call<R: 'static, F: Future<Output = Sendable<R>> + 'static>(&self, f: impl FnOnce() -> F + Send + 'static) -> BoxFuture<R> {
    let back = exec().port.clone();
    let id = NEXT_CALL.with(|n| n.replace(n.get() + 1));
    REPLIES.with(|m| m.borrow_mut().insert(id, (None, None)));
    self.send(Box::new(move || {
      let call = InFlight::start();
      spawn(async move {
        let _call = call; // done when the task ends, or when it is dropped
        let r = f().await;
        // A call whose task was dropped has no entry: the result is dropped here, on the thread of the caller.
        back.send(Box::new(move || {
          let w = REPLIES.with(|m| m.borrow_mut().get_mut(&id).and_then(|slot| { slot.0 = Some(Box::new(r.into_inner())); slot.1.take() }));
          if let Some(w) = w { w.wake() }
        }));
      });
    }));
    Box::pin(Reply::<R>(id, PhantomData))
  }
}
/// One call of another thread that runs on this one.
struct InFlight;
impl InFlight { fn start() -> InFlight { IN_FLIGHT.with(|n| n.set(n.get() + 1)); InFlight } }
impl Drop for InFlight { fn drop(&mut self) { IN_FLIGHT.with(|n| n.set(n.get() - 1)) } }
struct Reply<R>(u64, PhantomData<R>);
impl<R: 'static> Future for Reply<R> {
  type Output = R;
  fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<R> {
    let r = REPLIES.with(|m| m.borrow_mut().get_mut(&self.0).and_then(|slot| {
      if slot.0.is_none() { slot.1 = Some(cx.waker().clone()) } // the job that brings the result wakes this task
      slot.0.take()
    }));
    match r { Some(r) => Poll::Ready(*r.downcast::<R>().expect("the result of a call")), None => Poll::Pending }
  }
}
impl<R> Drop for Reply<R> { fn drop(&mut self) { REPLIES.with(|m| { m.borrow_mut().remove(&self.0); }) } }
/// In the module of a worker: runs `f` on the main thread, and gives its result.
pub fn call_main<R: 'static, F: Future<Output = Sendable<R>> + 'static>(f: impl FnOnce() -> F + Send + 'static) -> BoxFuture<R> {
  MAIN.get().expect("a worker calls the main thread: the program needs `nns_rt::run` or `nns_rt::on_main_wake`").call(f)
}
struct WorkerThread { port: Port, stopped: Cell<bool> }
impl WorkerThread {
  fn stop(&self) { if !self.stopped.replace(true) { self.port.send(Box::new(|| STOP.with(|s| s.set(true)))); } }
}
impl Drop for WorkerThread { fn drop(&mut self) { self.stop() } }
/// The handle of a worker. A call is a task of its thread: a call that waits lets the next one run. The thread ends
/// after `stop`, or when the last handle is dropped, when its tasks are done; it sleeps when it has no call.
#[derive(Clone)]
pub struct Worker(Rc<WorkerThread>);
impl Worker {
  pub fn spawn(args: Vec<Sendable<Box<dyn Any>>>) -> Worker {
    let (tx, rx) = mpsc::channel::<Job>();
    let sig = Signal::new();
    let (args, tx2, sig2) = (Sendable(args), tx.clone(), sig.clone());
    let thread = std::thread::spawn(move || {
      EXEC.with(|e| *e.borrow_mut() = Some(Exec::new(tx2, rx, sig2)));
      WORKER_ARGS.with(|a| *a.borrow_mut() = args.into_inner().into_iter().map(|x| x.0).collect());
      // After `stop` (or the drop of the last handle), the thread ends when no call of a handle runs, as a Web Worker
      // ends in TypeScript: a task that the worker started itself and that is not done is dropped (its `defer` blocks
      // run). Before, such a task (a loop that never ends) kept the thread alive.
      run_until(|_| STOP.with(|s| s.get()) && IN_FLIGHT.with(|n| n.get()) == 0);
      let open = TASKS.with(|t| std::mem::take(&mut t.borrow_mut().slots));
      drop(open);
    });
    Worker(Rc::new(WorkerThread { port: Port::new(tx, thread.thread().clone(), sig), stopped: Cell::new(false) }))
  }
  pub fn call<R: 'static, F: Future<Output = Sendable<R>> + 'static>(&self, f: impl FnOnce() -> F + Send + 'static) -> BoxFuture<R> {
    if self.0.stopped.get() { trap("the worker is stopped") }
    self.0.port.call(f)
  }
  /// No new call. The thread ends when the calls that it has are done.
  pub fn stop(&self) { self.0.stop() }
}
