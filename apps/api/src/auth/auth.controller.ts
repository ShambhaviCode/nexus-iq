import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res } from "@nestjs/common";
import { ApiCookieAuth, ApiBearerAuth, ApiHeader, ApiNoContentResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import {
  type LoginRequest,
  type RefreshRequest,
  type RegisterRequest,
  type SessionResponse,
  type UserDto,
  loginRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
  sessionResponseSchema,
  userSchema,
} from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { UnauthorizedError } from "../common/errors/app-error";
import { AuthRateLimit } from "../common/throttling/throttling";
import { ApiZodBody, ApiZodCreated, ApiZodOk, ZodValidationPipe } from "../common/validation/zod";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import {
  REFRESH_COOKIE,
  TOKEN_TRANSPORT_HEADER,
  clearSessionCookies,
  readCookie,
  setSessionCookies,
  wantsBodyTransport,
} from "./auth.cookies";
import { CurrentUser, Public, ReqMeta } from "./auth.decorators";
import { AuthService, type IssuedSession } from "./auth.service";
import { toSessionResponse, toUserDto } from "./session.presenter";
import type { AuthenticatedUser } from "./token.service";

const TransportHeader = ApiHeader({
  name: TOKEN_TRANSPORT_HEADER,
  required: false,
  description: "`body` returns tokens in the response body instead of HttpOnly cookies (non-browser clients).",
});

@ApiTags("auth")
@Controller("v1/auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post("register")
  @Public()
  @AuthRateLimit()
  @ApiOperation({ summary: "Create an account, its organization and a default workspace" })
  @TransportHeader
  @ApiZodBody(registerRequestSchema)
  @ApiZodCreated(sessionResponseSchema)
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionResponse> {
    return this.respond(await this.auth.register(body, meta), req, res);
  }

  @Post("login")
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.OK)
  @TransportHeader
  @ApiZodBody(loginRequestSchema)
  @ApiZodOk(sessionResponseSchema)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionResponse> {
    return this.respond(await this.auth.login(body, meta), req, res);
  }

  @Post("refresh")
  @Public()
  @AuthRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Rotate the refresh token (from cookie or body) and issue a new access token" })
  @TransportHeader
  @ApiZodBody(refreshRequestSchema)
  @ApiZodOk(sessionResponseSchema)
  async refresh(
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: RefreshRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionResponse> {
    const token = body.refreshToken ?? readCookie(req, REFRESH_COOKIE);
    if (!token) throw new UnauthorizedError("REFRESH_TOKEN_MISSING", "Refresh token required");
    try {
      return this.respond(await this.auth.refresh(token, meta), req, res);
    } catch (err) {
      if (err instanceof UnauthorizedError) clearSessionCookies(res, this.config);
      throw err;
    }
  }

  @Post("logout")
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Revoke the current session family and clear cookies" })
  @ApiZodBody(refreshRequestSchema)
  @ApiNoContentResponse()
  async logout(
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: RefreshRequest,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(body.refreshToken ?? readCookie(req, REFRESH_COOKIE), meta);
    clearSessionCookies(res, this.config);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiCookieAuth()
  @ApiZodOk(userSchema)
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserDto> {
    return toUserDto(await this.auth.getUser(user.userId));
  }

  private respond(session: IssuedSession, req: Request, res: Response): SessionResponse {
    const body = wantsBodyTransport(req);
    if (!body) setSessionCookies(res, this.config, session);
    return toSessionResponse(session, body);
  }
}
