import { Transform, Type } from 'class-transformer';
import { Equals, IsDefined, IsEmail, IsIn, IsInt, IsNotEmpty, IsString, Length, Matches, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

import { INDIAN_STATES, PIN } from './onboarding-rules';

const Trim = () => Transform(({ value }) => typeof value === 'string' ? value.trim() : value);
const WhenProvided = () => ValidateIf((_object, value) => value !== undefined);

export class SignupDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  businessName!: string;

  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  ownerName!: string;

  @Trim() @IsEmail({ allow_utf8_local_part: false })
  email!: string;

  @IsString() @Length(12, 128)
  password!: string;

  @Equals(true)
  termsAccepted!: true;
}

export class OnboardingAddressDto {
  @Trim() @IsString() @IsNotEmpty()
  line1!: string;

  @WhenProvided() @Trim() @IsString() @IsNotEmpty()
  line2?: string;

  @Trim() @IsString() @IsNotEmpty()
  city!: string;

  @Trim() @IsIn(Object.keys(INDIAN_STATES))
  stateCode!: string;

  @Trim() @Matches(PIN)
  postalCode!: string;

  @Equals('IN')
  country!: 'IN';
}

export class OnboardingTemplateDto {
  @IsString() @IsNotEmpty()
  templateId!: string;

  @IsString() @IsNotEmpty()
  version!: string;

  @IsIn(['A4', 'thermal'])
  paper!: 'A4' | 'thermal';

  @WhenProvided() @Matches(/^[0-9a-f]{24}$/i)
  logoId?: string;

  @WhenProvided() @IsString()
  terms?: string;

  @WhenProvided() @IsString()
  paymentDetails?: string;
}

export class OnboardingCompletionDto {
  @IsInt() @Min(0)
  version!: number;

  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  legalName!: string;

  @IsDefined() @ValidateNested() @Type(() => OnboardingAddressDto)
  address!: OnboardingAddressDto;

  @IsDefined() @ValidateNested() @Type(() => OnboardingAddressDto)
  outletAddress!: OnboardingAddressDto;

  @Trim() @IsIn(Object.keys(INDIAN_STATES))
  stateCode!: string;

  @Trim() @IsIn(['regular', 'unregistered'])
  registrationType!: 'regular' | 'unregistered';

  @WhenProvided() @Trim() @IsString()
  gstin?: string;

  @WhenProvided() @Trim() @Matches(/^\+?[0-9][0-9 ().-]{5,23}$/)
  phone?: string;

  @Trim() @IsString() @IsNotEmpty()
  invoiceSeries!: string;

  @Trim() @IsString() @IsNotEmpty()
  creditSeries!: string;

  @IsDefined() @ValidateNested() @Type(() => OnboardingTemplateDto)
  template!: OnboardingTemplateDto;

  @IsIn(['retail', 'wholesale'])
  defaultPriceTier!: 'retail' | 'wholesale';
}
