import * as React from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Props = React.ComponentProps<typeof Textarea> & {
  minRows?: number;
  maxHeight?: string;
};

export const AutoGrowTextarea = React.forwardRef<HTMLTextAreaElement, Props>(
  ({ minRows = 5, maxHeight = "50vh", className, value, onChange, ...props }, ref) => {
    const innerRef = React.useRef<HTMLTextAreaElement | null>(null);
    const setRefs = React.useCallback((el: HTMLTextAreaElement | null) => {
      innerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
    }, [ref]);

    React.useLayoutEffect(() => {
      const el = innerRef.current;
      if (!el) return;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }, [value]);

    return (
      <Textarea
        ref={setRefs}
        rows={minRows}
        value={value}
        onChange={onChange}
        style={{ maxHeight, ...props.style }}
        className={cn("overflow-y-auto resize-y leading-relaxed", className)}
        {...props}
      />
    );
  },
);
AutoGrowTextarea.displayName = "AutoGrowTextarea";