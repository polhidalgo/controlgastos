import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// SC_DATABASE_URL: the project's old DATABASE_URL still points at the ControlGastos database.
const sql = neon(process.env.SC_DATABASE_URL!);
export const db = drizzle(sql, { schema });
