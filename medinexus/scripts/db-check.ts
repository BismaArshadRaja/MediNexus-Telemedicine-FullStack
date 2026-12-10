import "dotenv/config";
import { MongoClient } from "mongodb";

// Usage: npm run db:check   (needs MONGODB_URI in .env)
const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set in .env");
  process.exit(1);
}
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "medinexus");
  const cols = await db.listCollections().toArray();
  console.log(`Connected OK. Database '${db.databaseName}' has ${cols.length} collections.`);
  for (const c of cols) console.log(` - ${c.name}: ${await db.collection(c.name).countDocuments()} docs`);
  console.log(cols.length === 0 ? "Empty: it will be seeded on first server start." : "Data present.");
} catch (e) {
  console.error("Connection failed:", (e as Error).message);
  process.exitCode = 1;
} finally {
  await client.close();
}
