import { Notice, fieldClass } from "@/components/ui";

export function Flash({ tone, children }: { tone: "green" | "red"; children: React.ReactNode }) {
  return <Notice tone={tone}>{children}</Notice>;
}

export const field = fieldClass;
