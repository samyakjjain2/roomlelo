import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

console.log(
  'Demo seed data has been removed for the clean Indore, Madhya Pradesh launch.\n' +
    'Onboard real properties via http://localhost:3000/landlord/new.\n' +
    'Tip: Set ADMIN_EMAILS=you@gmail.com (for Google/email login) or ADMIN_PHONES=+91XXXXXXXXXX in .env to grant yourself Admin access.',
);
