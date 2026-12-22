/**
 * Routes behind UserGuard or UserSelfGuard take a user as :id: a numeric id,
 * an email, or "me" for the signed-in user. The frontend sends "me" because
 * accounts are found by the token's sub, and the email in the Auth0 session
 * can differ from the stored one.
 */
export const SELF_USER_PARAM = 'me';

/**
 * The request's :id, after turning "me" into the signed-in user's numeric id.
 * The guards call it before any handler or service reads :id, so those don't
 * have to handle "me" themselves.
 */
export function resolveSelfUserParam(request: any): string | undefined {
  const user = request?.user?.user;
  if (request?.params?.id === SELF_USER_PARAM && user) {
    request.params.id = String(user.id);
  }
  return request?.params?.id;
}
