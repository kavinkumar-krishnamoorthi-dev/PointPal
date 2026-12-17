import { InjectionToken } from '@angular/core';
import { CapturedLink } from './auth-contract';

export const INITIAL_AUTH_LINK = new InjectionToken<{ value: CapturedLink | undefined }>('Initial auth fragment');
