declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    CALENDAR_ADMIN?: string;
    CALENDAR_SETUP?: string;
    BUCKET?: R2Bucket;
  }
}
