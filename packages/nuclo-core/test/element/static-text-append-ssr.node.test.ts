/// <reference path="../../types/index.d.ts" />
// @vitest-environment node
import "../../src/polyfill";
import { describe, expect, it } from "vitest";
import { renderToString } from "../../src/ssr/render-to-string";
import "../../src";

describe("static text children — SSR without a browser DOM", () => {
  it("emits the same markers as the modifier path did", () => {
    expect(renderToString(div("a", 1, "", span("b", "c"), () => "d", "e"))).toBe(
      "<div><!-- text-0 -->a<!-- text-1 -->1<!-- text-2 --><span><!-- text-3 -->b<!-- text-4 -->c</span>" +
      "<!-- text-4 -->d<!-- text-5 -->e</div>",
    );
  });

  it("escapes static text", () => {
    expect(renderToString(p("<b>&</b>", 0))).toBe("<p><!-- text-0 -->&lt;b&gt;&amp;&lt;/b&gt;<!-- text-1 -->0</p>");
  });
});
