"use client";
import { useEffect, useRef } from "react";
import ui from "./ui.module.css";

/**
 * A message that is already in the page when it opens. A live region announces
 * only later changes, so the message takes the focus and is read out then.
 * @param {{poruka: string}} props
 */
export default function PorukaPrijave({ poruka }) {
  const ref = useRef(/** @type {HTMLParagraphElement | null} */ (null));
  useEffect(() => {
    if (poruka) ref.current?.focus();
  }, [poruka]);
  return (
    <p ref={ref} className={ui.greska} tabIndex={-1} role="alert">
      {poruka}
    </p>
  );
}
