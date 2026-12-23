"use client";

import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLanguage } from "@/components/providers/Language";
import { fieldClass } from "@/components/ui/Workspace";

type PasswordFieldProps = Omit<ComponentProps<"input">, "type" | "className" | "id"> & { label: string };

export default function PasswordField({ label, ...input }: PasswordFieldProps) {
  const { text } = useLanguage();
  const id = useId();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="space-y-1">
      <label className="block" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input {...input} id={id} type={visible ? "text" : "password"} className={fieldClass + " pe-16"} />
        <button
          type="button"
          className="vision-password-toggle"
          aria-controls={id}
          aria-label={
            visible
              ? text("Hide password", "கடவுச்சொல்லை மறைக்கவும்")
              : text("Show password", "கடவுச்சொல்லைக் காட்டவும்")
          }
          onClick={() => setVisible((value) => !value)}
        >
          <Icon size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
