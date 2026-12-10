export default function BadRequest(message, code = 'BAD_REQUEST', details = null) {
  this.message = message;
  this.code = code;
  this.name = 'BadRequest';
  this.statusCode = 400;
  if (details) {
    this.details = details;
  }
}
