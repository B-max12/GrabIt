// Typed error codes → friendly user-facing language (doc §71–72).
export const ERROR_MESSAGES: Record<string, string> = {
  INVALID_URL: "The URL is not valid.",
  UNSUPPORTED_PROTOCOL: "This address uses a protocol Grabit cannot download from.",
  NETWORK_TIMEOUT: "Could not connect to the server.",
  CONNECTION_FAILED: "The connection could not be established.",
  HTTP_ERROR: "The server returned an error.",
  SERVER_NO_RESUME: "The server does not support resuming this download.",
  DISK_SPACE_LOW: "There is not enough disk space.",
  FILE_ACCESS_DENIED: "Grabit could not access the file.",
  INVALID_FILENAME: "The filename is not valid.",
  RESUME_NOT_SUPPORTED: "This download cannot be resumed.",
  RESOURCE_PROTECTED: "Protected content cannot be downloaded by Grabit.",
  UNSUPPORTED_RESOURCE: "This resource cannot be downloaded by Grabit.",
  RESOURCE_NOT_FOUND: "The resource could not be found.",
  RESOLVER_FAILED: "The resource could not be analyzed.",
  CHECKSUM_FAILED: "The downloaded file failed verification.",
  SETTINGS_INVALID: "The settings configuration is invalid.",
  DATABASE_ERROR: "An internal database error occurred.",
  UNKNOWN_ERROR: "Something went wrong.",
};

export function friendlyError(code?: string): string {
  return (code && ERROR_MESSAGES[code]) || ERROR_MESSAGES.UNKNOWN_ERROR;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
