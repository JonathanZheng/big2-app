import { pathToFileURL } from "node:url";

export async function checkHealth({
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
}, request = fetch) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url ?? "")) {
    throw new Error("Missing or invalid NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!key?.startsWith("sb_publishable_")) {
    throw new Error("Missing or invalid NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }

  // Exercise PostgREST and Postgres without retrieving any profile data.
  const endpoint = new URL("/rest/v1/profiles?select=id&limit=0", url);
  try {
    const response = await request(endpoint, {
      headers: { apikey: key },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return `HTTP ${response.status}`;
    const result = await response.json();
    if (!Array.isArray(result) || result.length) return "unexpected query result";
  } catch (error) {
    return error.name === "TimeoutError" ? "timeout" : "network or JSON error";
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const failure = await checkHealth(process.env).catch(error => error.message);
  if (failure) {
    console.error(`::error::Hosted Supabase read failed (${failure})`);
    process.exitCode = 1;
  } else {
    console.log("Hosted Supabase read succeeded");
  }
}
