export default function NotFound(message, code = 'NOT_FOUND') {
  this.message = message;
  this.code = code;
  this.name = 'NotFound';
  this.statusCode = 404;
}
