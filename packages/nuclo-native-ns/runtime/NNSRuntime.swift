// NNSRuntime (Swift): prototype subset for the worked examples. Not the final library.

// ---- string: equality, order, and hash by Unicode scalar values -----------------
// On the UTF-8 bytes: two strings have the same scalars when they have the same bytes, and the order of the bytes
// is the order of the scalars. Swift's `==` and `<` compare canonical equivalence, which NucloScript does not.
public func nnsEq(_ a: String, _ b: String) -> Bool {
  if a.utf8.count != b.utf8.count { return false }
  var a = a, b = b
  return a.withUTF8 { x in b.withUTF8 { y in x.elementsEqual(y) } }
}
public func nnsEq(_ a: String?, _ b: String?) -> Bool {
  if let a, let b { return nnsEq(a, b) }
  return a == nil && b == nil
}
public func nnsEq(_ a: [String], _ b: [String]) -> Bool {
  return a.elementsEqual(b, by: { x, y in nnsEq(x, y) })
}
/// Equality of a generic type. A string uses the scalar rules.
public func nnsEq<T: Equatable>(_ a: T, _ b: T) -> Bool {
  if let x = a as? String, let y = b as? String { return nnsEq(x, y) }
  return a == b
}
public func nnsCompare(_ a: String, _ b: String) -> Int32 {
  var a = a, b = b
  return a.withUTF8 { x in b.withUTF8 { y in
    for i in 0..<min(x.count, y.count) where x[i] != y[i] { return x[i] < y[i] ? -1 : 1 }
    return x.count == y.count ? 0 : (x.count < y.count ? -1 : 1)
  } }
}
/// Order of two values of a generic type. A string uses the scalar order.
public func nnsCompare<T: Comparable>(_ a: T, _ b: T) -> Int32 {
  if let x = a as? String, let y = b as? String { return nnsCompare(x, y) }
  return a < b ? -1 : (a == b ? 0 : 1)
}
public func hashScalars(_ s: String, into h: inout Hasher) {
  var s = s
  s.withUTF8 { h.combine(bytes: UnsafeRawBufferPointer($0)) }
  h.combine(s.utf8.count)
}
public func hashScalars(_ s: String?, into h: inout Hasher) {
  if let s { hashScalars(s, into: &h) } else { h.combine(0 as UInt8) }
}
public func hashScalars(_ xs: [String], into h: inout Hasher) {
  for s in xs { hashScalars(s, into: &h) }
}

// ---- list and string helpers ----------------------------------------------------
/// The element at `i`, or `nil` when the index is out of range.
public func nnsGet<T>(_ xs: [T], _ i: Int32) -> T? {
  return xs.indices.contains(Int(i)) ? xs[Int(i)] : nil
}
/// `s.trim()`: without the white space at the start and the end (no Foundation).
public func nnsTrim(_ s: String) -> String {
  let u = s.unicodeScalars
  guard let first = u.firstIndex(where: { !$0.properties.isWhitespace }) else { return "" }
  let last = u.lastIndex(where: { !$0.properties.isWhitespace })!
  if first == u.startIndex && u.index(after: last) == u.endIndex { return s }
  return String(String.UnicodeScalarView(u[first...last]))
}
/// The byte offset of the first `b` in `a` at `from` or after it. A match of UTF-8 bytes starts and ends at scalar
/// boundaries (UTF-8 is self-synchronizing), so it is a match of scalars.
func utf8Find(_ a: UnsafeBufferPointer<UInt8>, _ b: UnsafeBufferPointer<UInt8>, from: Int = 0) -> Int? {
  if b.isEmpty { return from }
  if b.count > a.count { return nil }
  let first = b[0]
  var i = from
  while i <= a.count - b.count {
    if a[i] == first {
      var j = 1
      while j < b.count && a[i + j] == b[j] { j += 1 }
      if j == b.count { return i }
    }
    i += 1
  }
  return nil
}
/// `s.includes(part)`, by scalar values. The empty string is in each string.
public func nnsIncludes(_ s: String, _ part: String) -> Bool {
  var s = s, part = part
  return s.withUTF8 { a in part.withUTF8 { b in utf8Find(a, b) != nil } }
}
/// `s.slice(start, end)`: positions count scalar values; a position out of range is moved into the range.
public func strSlice(_ s: String, _ start: Int32, _ end: Int32?) -> String {
  let scalars = s.unicodeScalars
  let n = scalars.count
  let from = min(max(Int(start), 0), n)
  let to = min(max(end.map { Int($0) } ?? n, from), n)
  if from == 0 && to == n { return s }
  let a = scalars.index(scalars.startIndex, offsetBy: from)
  return String(String.UnicodeScalarView(scalars[a..<scalars.index(a, offsetBy: to - from)]))
}
/// `s.indexOf(part)`: the scalar position of the first `part`, or -1; 0 for the empty part.
public func strIndexOf(_ s: String, _ part: String) -> Int32 {
  var s = s, part = part
  return s.withUTF8 { a in part.withUTF8 { b in
    guard let at = utf8Find(a, b) else { return -1 }
    var n: Int32 = 0 // the scalars before the match: the bytes that are not continuation bytes
    for i in 0..<at where a[i] & 0xC0 != 0x80 { n += 1 }
    return n
  } }
}
/// The parts of `s` between the separators, with the empty parts. The separator is matched by scalar values.
public func nnsSplit(_ s: String, _ sep: String) -> [String] {
  if sep.isEmpty { return s.unicodeScalars.map({ String($0) }) }
  var s = s, sep = sep
  return s.withUTF8 { a in sep.withUTF8 { b in
    var parts: [String] = []
    var from = 0
    while let at = utf8Find(a, b, from: from) {
      parts.append(String(decoding: UnsafeBufferPointer(rebasing: a[from..<at]), as: UTF8.self))
      from = at + b.count
    }
    parts.append(String(decoding: UnsafeBufferPointer(rebasing: a[from...]), as: UTF8.self))
    return parts
  } }
}

// ---- float to text: the ECMAScript Number::toString format --------------------
public func nnsText(_ x: Double) -> String {
  if x.isNaN { return "NaN" }
  if x == 0 { return "0" }
  if x.isInfinite { return x > 0 ? "Infinity" : "-Infinity" }
  let parts = "\(abs(x))".split(separator: "e") // the shortest digits that give the same value
  let mantissa = parts[0].split(separator: ".", omittingEmptySubsequences: false)
  var digits = Array(String(mantissa[0]) + (mantissa.count > 1 ? String(mantissa[1]) : ""))
  var n = mantissa[0].count + (parts.count > 1 ? Int(parts[1])! : 0)
  while digits.count > 1 && digits.last == "0" { digits.removeLast() }
  while digits.count > 1 && digits.first == "0" { digits.removeFirst(); n -= 1 }
  let k = digits.count
  var body: String
  if k <= n && n <= 21 {
    body = String(digits) + String(repeating: "0", count: n - k)
  } else if 0 < n && n <= 21 {
    body = String(digits[..<n]) + "." + String(digits[n...])
  } else if -6 < n && n <= 0 {
    body = "0." + String(repeating: "0", count: -n) + String(digits)
  } else {
    let e = n - 1
    body = String(digits[0]) + (k == 1 ? "" : "." + String(digits[1...])) + "e" + (e < 0 ? "-" : "+") + "\(abs(e))"
  }
  return x < 0 ? "-" + body : body
}

// ---- Result ---------------------------------------------------------------------
public enum Result<T, E> {
  case ok(T)
  case err(E)
}
extension Result: Equatable where T: Equatable, E: Equatable {}
extension Result: Hashable where T: Hashable, E: Hashable {}
extension Result: Sendable where T: Sendable, E: Sendable {}

// ---- Map and Set: insertion order, value semantics --------------------------------
/// A key that compares a string by its scalar values.
struct ScalarKey<K: Hashable>: Hashable {
  let k: K
  static func == (a: ScalarKey<K>, b: ScalarKey<K>) -> Bool {
    if let x = a.k as? String, let y = b.k as? String { return nnsEq(x, y) }
    return a.k == b.k
  }
  func hash(into h: inout Hasher) {
    if let s = k as? String { hashScalars(s, into: &h) } else { h.combine(k) }
  }
}
/// The entries in insertion order and the place of each key. A removal leaves a hole (`nil`); when holes are half of
/// the entries, the entries close up: a removal is O(1) amortized, not a pass over the order.
public struct Map<K: Hashable, V>: ExpressibleByDictionaryLiteral {
  var keyAt: [K?] = []
  var valAt: [V?] = []
  var index: [ScalarKey<K>: Int] = [:]
  var dead = 0
  public var size: Int32 { return Int32(index.count) }
  public init(dictionaryLiteral elements: (K, V)...) {
    for (k, v) in elements { self[k] = v }
  }
  public subscript(k: K) -> V? {
    get { return index[ScalarKey(k: k)].map { valAt[$0]! } }
    set {
      if let v = newValue {
        let key = ScalarKey(k: k)
        if let i = index[key] { valAt[i] = v } else { append(k, key, v) }
      } else {
        _ = delete(k)
      }
    }
    // `m[k]?.append(x)`: the value leaves the map for the change, so it has one holder and is not copied.
    _modify {
      let key = ScalarKey(k: k)
      if let i = index[key] {
        var v: V? = nil
        swap(&v, &valAt[i])
        defer { if v != nil { swap(&v, &valAt[i]) } else { remove(key, at: i) } }
        yield &v
      } else {
        var v: V? = nil
        defer { if let v { append(k, key, v) } }
        yield &v
      }
    }
  }
  mutating func append(_ k: K, _ key: ScalarKey<K>, _ v: V) {
    index[key] = keyAt.count
    keyAt.append(k)
    valAt.append(v)
  }
  mutating func remove(_ key: ScalarKey<K>, at i: Int) {
    index[key] = nil
    keyAt[i] = nil
    valAt[i] = nil
    dead += 1
    if index.isEmpty { keyAt.removeAll(); valAt.removeAll(); dead = 0 }
    else if dead * 2 > keyAt.count {
      var j = 0
      for i in 0..<keyAt.count {
        guard let k = keyAt[i] else { continue }
        keyAt.swapAt(i, j)
        valAt.swapAt(i, j)
        index[ScalarKey(k: k)] = j
        j += 1
      }
      keyAt.removeLast(keyAt.count - j)
      valAt.removeLast(valAt.count - j)
      dead = 0
    }
  }
  public mutating func delete(_ k: K) -> Bool {
    let key = ScalarKey(k: k)
    guard let i = index[key] else { return false }
    remove(key, at: i)
    return true
  }
}
public func nnsKeys<K, V>(_ m: Map<K, V>) -> [K] { return m.dead == 0 ? m.keyAt.map { $0! } : m.keyAt.compactMap { $0 } }
public struct Set<T: Hashable> {
  var at: [T?] = []
  var index: [ScalarKey<T>: Int] = [:]
  var dead = 0
  /// The values, in insertion order: a loop over the set reads this.
  public var order: LazyMapSequence<LazyFilterSequence<[T?]>, T> { return at.lazy.filter { $0 != nil }.map { $0! } }
  public var size: Int32 { return Int32(index.count) }
  public init(_ xs: [T]) {
    for x in xs { add(x) }
  }
  public func has(_ v: T) -> Bool { return index[ScalarKey(k: v)] != nil }
  public mutating func add(_ v: T) {
    let key = ScalarKey(k: v)
    if index[key] == nil { index[key] = at.count; at.append(v) }
  }
  public mutating func delete(_ v: T) -> Bool {
    let key = ScalarKey(k: v)
    guard let i = index.removeValue(forKey: key) else { return false }
    at[i] = nil
    dead += 1
    if index.isEmpty { at.removeAll(); dead = 0 }
    else if dead * 2 > at.count {
      at.removeAll(where: { $0 == nil })
      for (j, x) in at.enumerated() { index[ScalarKey(k: x!)] = j }
      dead = 0
    }
    return true
  }
}

// ---- sort: in place and stable -----------------------------------------------------
public func nnsSort<T>(_ xs: inout [T], _ less: (T, T) -> Bool) {
  let sorted = xs.enumerated().sorted(by: { a, b in
    if less(a.element, b.element) { return true }
    if less(b.element, a.element) { return false }
    return a.offset < b.offset
  })
  xs = sorted.map({ $0.element })
}

// ---- tasks ------------------------------------------------------------------------
public struct NNSTask<T: Sendable>: Sendable {
  let task: Task<T, Error>
  public func cancel() { task.cancel() }
  /// The result, or `nil` when the task was cancelled.
  public func join() async -> T? { return try? await task.value }
}
/// The task starts later, on the main actor. A task that was cancelled before its start runs no code.
@MainActor
public func spawn<T: Sendable>(_ body: @escaping @MainActor () async throws -> T) -> NNSTask<T> {
  return NNSTask(task: Task { @MainActor in
    try Task.checkCancellation()
    return try await body()
  })
}

// ---- traps -------------------------------------------------------------------
/// `trap(message)` where a value is expected: the result takes the type of its place.
func nnsTrap<T>(_ message: String) -> T { fatalError(message) }
/// The message is computed only when the check fails.
func nnsToByte(_ n: Int32) -> UInt8 {
  guard let b = UInt8(exactly: n) else { fatalError("toByte: value out of range") }
  return b
}
func nnsAssert(_ condition: Bool, _ message: @autoclosure () -> String) { if !condition { fatalError(message()) } }
