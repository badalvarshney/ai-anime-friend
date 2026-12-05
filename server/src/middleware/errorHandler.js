export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
}

export function errorHandler(err, req, res, _next) {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  const message =
    err.code === 'LIMIT_FILE_SIZE'
      ? 'Uploaded VRM file is too large (max 50 MB)'
      : err.message || 'Internal Server Error';

  if (status >= 500) {
    console.error('[Server Error]', err);
  }

  res.status(status).json({
    error: status >= 500 ? 'Internal Server Error' : 'Request Error',
    message,
    ...(err.details ? { details: err.details } : {}),
  });
}
