import { type ArgumentMetadata, type PipeTransform, applyDecorators } from "@nestjs/common";
import { ApiBody, ApiOkResponse, ApiCreatedResponse, ApiQuery } from "@nestjs/swagger";
import { z } from "zod";
import { ValidationFailedError } from "../errors/app-error";

/** Validates and transforms input with a Zod schema; failures become 400 VALIDATION_FAILED. */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown, _metadata: ArgumentMetadata): z.output<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new ValidationFailedError(
        result.error.issues.map((i) => ({ path: i.path.join(".") || "(root)", message: i.message })),
      );
    }
    return result.data;
  }
}

type OpenApiSchema = Record<string, unknown>;

/** Converts a Zod schema to an OpenAPI 3.0 schema object (input or output side). */
export function toOpenApi(schema: z.ZodType, io: "input" | "output" = "output"): OpenApiSchema {
  return z.toJSONSchema(schema, { target: "openapi-3.0", io, unrepresentable: "any" });
}

export const ApiZodBody = (schema: z.ZodType) => ApiBody({ schema: toOpenApi(schema, "input") });

export const ApiZodOk = (schema: z.ZodType, description?: string) =>
  ApiOkResponse({ schema: toOpenApi(schema), description });

export const ApiZodCreated = (schema: z.ZodType, description?: string) =>
  ApiCreatedResponse({ schema: toOpenApi(schema), description });

/** Documents each property of an object schema as a query parameter. */
export function ApiZodQuery(schema: z.ZodObject) {
  const json = toOpenApi(schema, "input") as { properties?: Record<string, OpenApiSchema>; required?: string[] };
  const decorators = Object.entries(json.properties ?? {}).map(([name, propSchema]) =>
    ApiQuery({ name, required: json.required?.includes(name) ?? false, schema: propSchema }),
  );
  return applyDecorators(...decorators);
}
