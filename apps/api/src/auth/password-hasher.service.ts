import { Inject, Injectable } from "@nestjs/common";
import * as argon2 from "argon2";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";

/** Argon2id with OWASP-recommended minimums (m=19 MiB, t=2, p=1) or stronger, from config. */
@Injectable()
export class PasswordHasher {
  private readonly options: argon2.HashOptions;
  private dummyHash: Promise<string> | undefined;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.options = {
      type: argon2.argon2id,
      memoryCost: config.ARGON2_MEMORY_KIB,
      timeCost: config.ARGON2_TIME_COST,
      parallelism: config.ARGON2_PARALLELISM,
    };
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password, this.options);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false; // malformed hash: treat as mismatch, never as a server error leak
    }
  }

  /** True when the stored hash uses weaker parameters than currently configured. */
  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, this.options);
  }

  /**
   * Burns the same CPU/memory as a real verification when the account does not exist,
   * so response timing does not reveal which emails are registered.
   */
  async verifyAgainstDummy(password: string): Promise<false> {
    const dummy = (this.dummyHash ??= argon2.hash("nexus-timing-equaliser-not-a-password", this.options));
    await argon2.verify(await dummy, password).catch(() => false);
    return false;
  }
}
