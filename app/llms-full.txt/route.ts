import { buildLlmsTxt, llmsResponse } from "@/lib/llms";

/** /llms-full.txt — llms.txt with each listing's and article's summary, for assistants that read the whole file. */
export const revalidate = 3600;

export async function GET() {
  return llmsResponse(await buildLlmsTxt({ full: true }));
}
