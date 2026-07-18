import { ApiProperty } from '@nestjs/swagger';
import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IANAZone } from 'luxon';

// Rejects anything Luxon doesn't recognise as a real IANA zone (e.g. 'Foo/Bar',
// 'UTC+3'). Keeps the timezone contract honest before it reaches local-day.ts.
@ValidatorConstraint({ name: 'isIanaTimezone', async: false })
export class IsIanaTimezoneConstraint implements ValidatorConstraintInterface {
  validate(value: string): boolean {
    return typeof value === 'string' && IANAZone.isValidZone(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} must be a valid IANA timezone (e.g. Asia/Beirut)`;
  }
}

export function IsIanaTimezone(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options,
      validator: IsIanaTimezoneConstraint,
    });
  };
}

export class UpdateMeDto {
  @ApiProperty({ example: 'Asia/Beirut', description: 'IANA timezone identifier.' })
  @IsIanaTimezone()
  timezone!: string;
}
