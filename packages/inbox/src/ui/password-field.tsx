// The password box (a house rule): an eye button shows and hides what was typed, with its
// own hint saying which it will do.
import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState } from "react";
import { Hint } from "./hint";
import { TextField, type TextFieldProps } from "./text-field";
import "./password-field.css";

export const PasswordField = forwardRef<HTMLInputElement, Omit<TextFieldProps, "type" | "end">>(function PasswordField(props, ref) {
  const [shown, setShown] = useState(false);
  const words = shown ? "Hide password" : "Show password";
  return (
    <TextField
      {...props}
      ref={ref}
      type={shown ? "text" : "password"}
      spellCheck={false}
      autoCapitalize="none"
      end={
        <Hint text={words}>
          <button type="button" className="eye" aria-label={words} aria-pressed={shown} onClick={() => setShown((s) => !s)}>
            {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </Hint>
      }
    />
  );
});
