import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Folder temporar pentru imagini, setat înainte ca `env` să fie încărcat (`saveImage` îl creează).
const { uploadDir } = vi.hoisted(() => {
  const tmp = process.env.TMPDIR ?? process.env.TEMP ?? "/tmp";
  const dir = `${tmp}/dogapp-uploads-${process.pid}-${Date.now()}`;
  process.env.UPLOAD_DIR = dir;
  return { uploadDir: dir };
});

import { app } from "../../src/app.js";
import * as authService from "../../src/services/auth.service.js";
import { deleteAllUploadsOf, deleteOwnUpload, deleteReplacedUpload } from "../../src/services/uploads.service.js";
import { signAccessToken } from "../../src/utils/jwt.js";

vi.mock("../../src/services/auth.service.js", () => ({
  findAuthUserById: vi.fn(),
}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const token = signAccessToken(USER_ID);
const findAuthUserMock = vi.mocked(authService.findAuthUserById);

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]);

function upload(body: Buffer, contentType = "image/png") {
  return request(app)
    .post("/api/uploads/images")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", contentType)
    .send(body);
}

const fileOf = (url: string) => path.join(uploadDir, url.replace("/api/uploads/", ""));

describe("uploads routes", () => {
  beforeEach(() => {
    findAuthUserMock.mockResolvedValue({
      id: USER_ID,
      email: "ana@demo.local",
      firstName: "Ana",
      lastName: "Pop",
      avatarUrl: null,
      approxLatitude: 46.77,
      approxLongitude: 23.59,
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  afterAll(() => {
    rmSync(uploadDir, { recursive: true, force: true });
  });

  it("requires a token to upload", async () => {
    const res = await request(app).post("/api/uploads/images").set("Content-Type", "image/png").send(PNG);
    expect(res.status).toBe(401);
  });

  it("saves an image under a random name prefixed by the owner and serves it publicly", async () => {
    const res = await upload(PNG);
    expect(res.status).toBe(201);
    expect(res.body.data.url).toMatch(new RegExp(`^/api/uploads/${USER_ID}_[0-9a-f-]{36}\\.png$`));
    expect(existsSync(fileOf(res.body.data.url))).toBe(true);

    const served = await request(app).get(res.body.data.url).buffer(true);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toBe("image/png");
    expect(served.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);
  });

  it("detects the type from the bytes, not from the Content-Type", async () => {
    const res = await upload(JPEG, "image/png");
    expect(res.status).toBe(201);
    expect(res.body.data.url).toMatch(/\.jpg$/);

    const webp = await upload(WEBP, "image/webp");
    expect(webp.body.data.url).toMatch(/\.webp$/);
  });

  it("rejects files that are not JPEG/PNG/GIF/WebP (e.g. SVG)", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const res = await upload(svg, "image/svg+xml");
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("UNSUPPORTED_IMAGE");
  });

  it("rejects an empty body or a non-image Content-Type", async () => {
    expect((await upload(Buffer.alloc(0))).status).toBe(400);
    const json = await request(app)
      .post("/api/uploads/images")
      .set("Authorization", `Bearer ${token}`)
      .send({ image: "x" });
    expect(json.status).toBe(400);
  });

  it("rejects images over 5 MB", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const res = await upload(big);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("answers 404 for invalid or missing file names", async () => {
    expect((await request(app).get("/api/uploads/..%2F.env")).status).toBe(404);
    expect((await request(app).get("/api/uploads/whatever.png")).status).toBe(404);
    const missing = `${USER_ID}_33333333-3333-4333-8333-333333333333.png`;
    const res = await request(app).get(`/api/uploads/${missing}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("uploads cleanup", () => {
  beforeEach(() => {
    findAuthUserMock.mockResolvedValue({
      id: USER_ID,
      email: "ana@demo.local",
      firstName: "Ana",
      lastName: "Pop",
      avatarUrl: null,
      approxLatitude: 46.77,
      approxLongitude: 23.59,
    });
  });

  it("deletes only the owner's own uploads", async () => {
    const { body } = await upload(PNG);
    const url: string = body.data.url;

    await deleteOwnUpload(url, OTHER_ID);
    expect(existsSync(fileOf(url))).toBe(true);
    await deleteOwnUpload("https://example.com/a.png", USER_ID);
    await deleteOwnUpload(null, USER_ID);

    await deleteOwnUpload(url, USER_ID);
    expect(existsSync(fileOf(url))).toBe(false);
    // A doua oară fișierul lipsește: fără eroare.
    await deleteOwnUpload(url, USER_ID);
  });

  it("deletes the previous image only when it changed", async () => {
    const { body } = await upload(PNG);
    const url: string = body.data.url;
    await deleteReplacedUpload(url, url, USER_ID);
    expect(existsSync(fileOf(url))).toBe(true);
    await deleteReplacedUpload(url, null, USER_ID);
    expect(existsSync(fileOf(url))).toBe(false);
  });

  it("deletes all uploads of a user when the account is deleted", async () => {
    await upload(PNG);
    await upload(JPEG);
    const otherFile = path.join(uploadDir, `${OTHER_ID}_33333333-3333-4333-8333-333333333333.png`);
    writeFileSync(otherFile, PNG);

    await deleteAllUploadsOf(USER_ID);
    const left = readdirSync(uploadDir);
    expect(left.some((name) => name.startsWith(USER_ID))).toBe(false);
    expect(left).toContain(path.basename(otherFile));
  });
});
