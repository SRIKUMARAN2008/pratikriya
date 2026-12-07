import { describe, expect, test } from "vitest";
import { decodeXmlEntities, isLegacyOffice, officeKind, xmlPartToText } from "../office-text";

describe("office-text", () => {
  test("detects Office kinds by extension", () => {
    expect(officeKind("Chapter 3.DOCX")).toBe("docx");
    expect(officeKind("lecture.pptx")).toBe("pptx");
    expect(officeKind("notes.pdf")).toBeNull();
    expect(isLegacyOffice("old.doc")).toBe(true);
    expect(isLegacyOffice("old.ppt")).toBe(true);
    expect(isLegacyOffice("new.docx")).toBe(false);
  });

  test("decodes XML entities", () => {
    expect(decodeXmlEntities("a &lt; b &amp;&amp; c &gt; d &#8804; &#x3A9;")).toBe(
      "a < b && c > d ≤ Ω",
    );
  });

  test("turns Word XML paragraphs into lines", () => {
    const xml =
      '<w:body><w:p><w:r><w:t>Ohm&apos;s law:</w:t></w:r><w:r><w:t xml:space="preserve"> V = IR</w:t></w:r></w:p>' +
      "<w:p><w:r><w:t>Units</w:t><w:tab/><w:t>volts</w:t></w:r></w:p><w:p></w:p></w:body>";
    expect(xmlPartToText(xml)).toBe("Ohm's law: V = IR\nUnits\tvolts");
  });

  test("turns slide XML paragraphs into lines", () => {
    const xml =
      "<p:sld><a:p><a:r><a:t>Diodes</a:t></a:r></a:p><a:p><a:r><a:t>Forward bias</a:t></a:r></a:p></p:sld>";
    expect(xmlPartToText(xml)).toBe("Diodes\nForward bias");
  });
});
