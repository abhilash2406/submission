export default function Conflict(message, code = 'CONFLICT') {
  this.message = message;
  this.code = code;
  this.name = 'Conflict';
  this.statusCode = 409;
}
