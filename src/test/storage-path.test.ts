import { describe, it, expect } from "vitest";
import { toStoragePath } from "@/lib/storage-path";

describe("toStoragePath", () => {
  it("reduziert alte .com-Adressen auf den Pfad", () => {
    expect(toStoragePath("https://api.mb-portal.com/storage/v1/object/sign/kyc-documents/u1/front.jpg?token=x", "kyc-documents")).toBe("u1/front.jpg");
  });
  it("lässt reine Pfade und Bucket-Präfixe zu", () => {
    expect(toStoragePath("u1/a.pdf", "documents")).toBe("u1/a.pdf");
    expect(toStoragePath("signatures/u1/s.png", "signatures")).toBe("u1/s.png");
  });
  it("lehnt fremde Adressen ab", () => {
    expect(toStoragePath("https://example.org/x.png", "signatures")).toBeNull();
  });
});
