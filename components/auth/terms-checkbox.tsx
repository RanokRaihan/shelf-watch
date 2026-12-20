import type { AnyFieldApi } from "@tanstack/react-form";
import Link from "next/link";

import { isFieldInvalid, toFieldErrors } from "@/components/form/text-field";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldError, FieldLabel } from "@/components/ui/field";

const DOCUMENTS = {
  terms: { text: "I agree to the", href: "/terms", title: "Terms and Conditions" },
  privacy: { text: "I acknowledge the", href: "/privacy", title: "Privacy Policy" },
};

type TermsCheckboxProps = {
  field: AnyFieldApi;
  document: keyof typeof DOCUMENTS;
};

export function TermsCheckbox({ field, document }: TermsCheckboxProps) {
  const isInvalid = isFieldInvalid(field);
  const { text, href, title } = DOCUMENTS[document];
  const errorId = `${field.name}-error`;

  return (
    <Field orientation="horizontal" data-invalid={isInvalid}>
      <Checkbox
        id={field.name}
        name={field.name}
        checked={field.state.value}
        onCheckedChange={(checked) => field.handleChange(checked)}
        onBlur={field.handleBlur}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? errorId : undefined}
        required
        className="size-5"
      />
      <FieldContent>
        <FieldLabel htmlFor={field.name} className="font-normal">
          <span>
            {text}{" "}
            {/* New tab, so a half-filled form isn't lost. */}
            <Link
              href={href}
              target="_blank"
              className="font-medium underline underline-offset-4"
            >
              {title}
            </Link>
          </span>
        </FieldLabel>
        {isInvalid && (
          <FieldError id={errorId} errors={toFieldErrors(field.state.meta.errors)} />
        )}
      </FieldContent>
    </Field>
  );
}
