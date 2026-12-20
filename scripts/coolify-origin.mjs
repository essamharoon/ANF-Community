// Trust deployment configuration only. Never derive the owner origin from request headers.
export function consoleOrigin({ANF_CONSOLE_ORIGIN, COOLIFY_URL}) {
  const configured = ANF_CONSOLE_ORIGIN || COOLIFY_URL
  const url = configured && URL.canParse(configured) ? new URL(configured) : null
  if (!url || url.protocol !== 'https:' || configured.includes(',') ||
      (configured !== url.origin && configured !== url.origin + '/')) {
    throw Error('Choose one HTTPS domain for console in Coolify Public access or set ANF_CONSOLE_ORIGIN to its exact HTTPS origin. Remove stale overrides and extra domains.')
  }
  // Some versions retain the internal routing port in the generated URL.
  if (!ANF_CONSOLE_ORIGIN && url.port === '8080') url.port = ''
  return url.origin
}
