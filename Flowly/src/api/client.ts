/**
 * Compatibility shim — prefer importing transport utilities from `@/services/http`
 * and operation grouping from `@/entities/operation/grouping`.
 */
export {
  API_BASE_URL,
  API_PREFIX,
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  AUTH_SESSION_EXPIRED_EVENT,
  ApiError,
  isApiError,
  getUserFacingErrorMessage,
  setAuthToken,
  getAuthToken,
  setRefreshToken,
  getRefreshToken,
  clearSessionTokens,
  removeAuthToken,
  httpRequest,
  apiRequest,
  apiMultipartRequest,
  uploadImageFile,
  MULTIPART_TIMEOUT_MS,
  type ApiErrorKind,
  type ApiErrorOptions,
  type HttpRequestOptions,
  type MultipartRequestMessages,
} from '@/services/http';

export { groupOperationsIntoSections } from '@/entities/operation/grouping';
export type { OperationPageResponse } from '@/types/operation';
