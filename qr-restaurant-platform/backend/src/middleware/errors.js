class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function notFound(req, res) {
  res.status(404).json({ error: 'Route introuvable' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Requête trop volumineuse' });
  }
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Cette ressource existe déjà' });
  }
  if (err.code === '23503') {
    return res.status(409).json({ error: 'Opération impossible : ressource liée à d’autres données' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ error: 'Valeur invalide pour cette ressource' });
  }
  if (err.code === '22P02') {
    return res.status(400).json({ error: 'Identifiant invalide' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Erreur serveur' });
}

module.exports = { HttpError, asyncHandler, notFound, errorHandler };
