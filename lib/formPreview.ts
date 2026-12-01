import type { ViewForm } from "@/components/forms/FormScreen";
import type { FormLayout } from "@/lib/forms";

/** The builder and its preview frame talk with postMessage, same origin only. */
export const PREVIEW_FROM_BUILDER = "pavani-form-builder";
export const PREVIEW_READY = "pavani-form-preview-ready";

export interface PreviewMessage {
  source: typeof PREVIEW_FROM_BUILDER;
  form?: ViewForm;
  focusId?: string | null;
  layout?: FormLayout;
}
