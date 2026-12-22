import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { resolveSelfUserParam } from './self-user-param';

@Injectable()
export class UserSelfGuard implements CanActivate {
  constructor() {}

  canActivate(context: ExecutionContext) {
    const request = context.getArgByIndex(0);
    const user = request.user?.user;
    const userId = resolveSelfUserParam(request);

    if (user?.email === userId) {
      return true;
    }

    if (user?.id === Number(userId)) {
      return true;
    }

    return false;
  }
}
