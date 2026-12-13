/**
 * Handles requests to undefined routes and forwards a 404 error
 * to the centralized error-handling middleware.
 */
export const notFoundHandler = (req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
};
