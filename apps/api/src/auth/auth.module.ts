import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuditModule } from "../audit/audit.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { PasswordHasher } from "./password-hasher.service";
import { SessionRevocationStore } from "./session-revocation.store";
import { TokenService } from "./token.service";

@Module({
  // Secrets/options are passed per call from validated config; nothing is read from process.env here.
  imports: [JwtModule.register({}), AuditModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordHasher, TokenService, JwtAuthGuard, SessionRevocationStore],
  exports: [TokenService, JwtAuthGuard, SessionRevocationStore],
})
export class AuthModule {}
