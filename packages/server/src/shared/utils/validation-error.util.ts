import { BadRequestException, ValidationError } from '@nestjs/common';

function flatten(errors: ValidationError[], parent = ''): unknown[] {
  const result: unknown[] = [];
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      result.push({
        field: path,
        constraints: Object.values(error.constraints),
      });
    }
    if (error.children?.length) {
      result.push(...flatten(error.children, path));
    }
  }
  return result;
}

export function validationExceptionFactory(
  errors: ValidationError[],
): BadRequestException {
  const details = flatten(errors);
  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_FAILED',
    message: 'Dữ liệu gửi lên không hợp lệ.',
    details,
  });
}
