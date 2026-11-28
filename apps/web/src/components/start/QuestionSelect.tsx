"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { competencyLabel, type Question } from "@/lib/questions";

/**
 * A dropdown of questions. The list floats over the content below it instead
 * of pushing it down, and scrolls once it's taller than about seven options.
 */
export function QuestionSelect({
  questions,
  value,
  onChange,
}: {
  questions: readonly Question[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // The option keyboard arrows and hover point at; Enter picks it.
  const [active, setActive] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const selected = questions.find((question) => question.id === value);

  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  // Keep the active option in view while moving with the keyboard.
  useEffect(() => {
    if (open)
      listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const openList = () => {
    setActive(
      Math.max(
        0,
        questions.findIndex((q) => q.id === value),
      ),
    );
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const choose = (question: Question) => {
    onChange(question.id);
    close();
  };

  const onButtonKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (event: KeyboardEvent) => {
    const last = questions.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(last, active + 1),
      ArrowUp: Math.max(0, active - 1),
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(questions[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onButtonKeyDown}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border bg-panel px-4 py-3.5 text-left text-sm transition-colors hover:border-track ${
          open || selected ? "border-accent" : "border-edge"
        }`}
      >
        {selected ? (
          <span className="leading-relaxed text-foreground">
            {selected.text}
            <Competencies question={selected} />
          </span>
        ) : (
          <span className="leading-relaxed text-muted">Select a question</span>
        )}
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>

      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-label="Behavioral questions"
          aria-activedescendant={`${id}-${questions[active]?.id}`}
          onKeyDown={onListKeyDown}
          // Clicking an option keeps focus on the list, so a blur means the
          // user clicked or tabbed somewhere else.
          onBlur={(event) => {
            if (event.relatedTarget !== buttonRef.current) setOpen(false);
          }}
          className="materialize absolute inset-x-0 top-full z-20 mt-2 max-h-80 overflow-y-auto overscroll-contain rounded-xl border border-edge bg-panel/95 p-1 shadow-xl shadow-black/10 backdrop-blur-xl focus:outline-none"
        >
          {questions.map((question, index) => {
            const isSelected = question.id === value;
            return (
              <li
                key={question.id}
                id={`${id}-${question.id}`}
                role="option"
                aria-selected={isSelected}
                onClick={() => choose(question)}
                onPointerMove={() => setActive(index)}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-sm leading-relaxed ${
                  index === active ? "bg-panel-raised" : ""
                } ${isSelected ? "text-link" : "text-foreground"}`}
              >
                <span>
                  {question.text}
                  <Competencies question={question} />
                </span>
                {isSelected && (
                  <span aria-hidden className="text-link">
                    ✓
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Competencies({ question }: { question: Question }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {question.competencies.map((competency) => (
        <span
          key={competency}
          className="rounded-full bg-panel-raised px-2 py-0.5 text-[11px] leading-4 text-muted"
        >
          {competencyLabel(competency)}
        </span>
      ))}
    </span>
  );
}
