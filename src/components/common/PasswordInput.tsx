import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  inputClassName?: string;
}

/**
 * Reusable password field with an accessible Show / Hide visibility toggle button.
 */
export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ inputClassName = 'ui-input', className = '', style, ...rest }, ref) => {
    const [visible, setVisible] = useState(false);

    return (
      <div className={`password-input-wrap ${className}`.trim()}>
        <input
          {...rest}
          ref={ref}
          type={visible ? 'text' : 'password'}
          className={`${inputClassName} password-input-field`.trim()}
          style={style}
        />
        <button
          type="button"
          className="password-toggle-btn"
          onClick={() => setVisible(prev => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          title={visible ? 'Hide password' : 'Show password'}
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    );
  },
);

PasswordInput.displayName = 'PasswordInput';
