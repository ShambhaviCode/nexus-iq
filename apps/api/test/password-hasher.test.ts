import { PasswordHasher } from "../src/auth/password-hasher.service";
import { loadConfig } from "../src/config/env.schema";

const config = loadConfig({
  DATABASE_URL: "postgresql://u:p@localhost/db",
  REDIS_URL: "redis://localhost",
  JWT_ACCESS_SECRET: "x".repeat(32),
});

describe("PasswordHasher", () => {
  const hasher = new PasswordHasher(config);

  it("produces Argon2id hashes with the configured parameters", async () => {
    const hash = await hasher.hash("correct horse battery");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hasher.needsRehash(hash)).toBe(false);
  });

  it("verifies correct passwords and rejects wrong ones and malformed hashes", async () => {
    const hash = await hasher.hash("correct horse battery");
    await expect(hasher.verify(hash, "correct horse battery")).resolves.toBe(true);
    await expect(hasher.verify(hash, "wrong")).resolves.toBe(false);
    await expect(hasher.verify("not-a-hash", "x")).resolves.toBe(false);
  });

  it("flags hashes made with weaker parameters for rehash", async () => {
    const strong = new PasswordHasher({ ...config, ARGON2_MEMORY_KIB: 65536 });
    expect(strong.needsRehash(await hasher.hash("pw-123456789012"))).toBe(true);
  });

  it("dummy verification always fails", async () => {
    await expect(hasher.verifyAgainstDummy("anything")).resolves.toBe(false);
  });
});
