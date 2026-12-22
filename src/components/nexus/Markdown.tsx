// Renderizador Markdown seguro para o Nexus IA.
// GFM (tabelas, listas, checkboxes), LaTeX (KaTeX), code highlight (highlight.js)
// e sanitização (rehype-sanitize) para prevenir XSS.
import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import { Copy } from "lucide-react";
import { toast } from "sonner";

// Permitir classes necessárias para KaTeX e highlight.js sem abrir brechas.
const schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ["className"]],
    span: [...(defaultSchema.attributes?.span ?? []), ["className"], ["style"]],
    div: [...(defaultSchema.attributes?.div ?? []), ["className"]],
    a: [
      ...(defaultSchema.attributes?.a ?? []),
      ["target"],
      ["rel"],
    ],
  },
  clobberPrefix: "md-",
};

function MarkdownView({ children }: { children: string }) {
  return (
    <div className="nx-md text-sm leading-relaxed break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeSanitize, schema],
          rehypeKatex,
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        components={{
          a: (props) => (
            <a {...props} target="_blank" rel="noreferrer noopener" />
          ),
          pre: ({ children, ...rest }) => {
            // children é o elemento <code>; extrai o texto para o botão copiar.
            const text = extractText(children);
            return (
              <div className="group relative my-2 overflow-hidden rounded-md border border-border bg-[#0d1117]">
                <button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(text)
                      .then(() => toast.success("Código copiado"))
                  }
                  className="absolute right-1.5 top-1.5 hidden rounded-md border border-border bg-card/70 px-1.5 py-0.5 text-[10px] text-muted-foreground group-hover:flex items-center gap-1"
                  aria-label="Copiar código"
                >
                  <Copy className="size-[10px]" strokeWidth={1.75} /> copy
                </button>
                <pre
                  {...rest}
                  className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed"
                >
                  {children}
                </pre>
              </div>
            );
          },
          code: ({ className, children, ...rest }: any) => {
            const isBlock = /language-/.test(className ?? "");
            if (isBlock) {
              return (
                <code className={className} {...rest}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]"
                {...rest}
              >
                {children}
              </code>
            );
          },
          table: (props) => (
            <div className="my-2 overflow-x-auto rounded-md border border-border">
              <table {...props} className="w-full text-xs" />
            </div>
          ),
          th: (props) => (
            <th
              {...props}
              className="border-b border-border bg-muted/40 px-2 py-1 text-left font-semibold"
            />
          ),
          td: (props) => (
            <td {...props} className="border-b border-border/60 px-2 py-1 align-top" />
          ),
          ul: (props) => <ul {...props} className="my-1 list-disc pl-5 space-y-0.5" />,
          ol: (props) => <ol {...props} className="my-1 list-decimal pl-5 space-y-0.5" />,
          h1: (props) => <h1 {...props} className="mt-2 mb-1 font-display text-base font-semibold" />,
          h2: (props) => <h2 {...props} className="mt-2 mb-1 font-display text-[15px] font-semibold" />,
          h3: (props) => <h3 {...props} className="mt-2 mb-1 font-display text-sm font-semibold" />,
          blockquote: (props) => (
            <blockquote
              {...props}
              className="my-2 border-l-2 border-primary/60 pl-3 text-muted-foreground"
            />
          ),
          hr: () => <hr className="my-3 border-border" />,
          p: (props) => <p {...props} className="my-1 whitespace-pre-wrap" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function extractText(node: any): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (typeof node === "object" && node.props) return extractText(node.props.children);
  return "";
}

/** V39: só refaz a formatação quando o texto muda. Antes, cada letra digitada no chat reformatava TODAS as
 *  mensagens (tabelas, fórmulas, código colorido) e a digitação travava em conversa longa. */
export const Markdown = memo(MarkdownView, (a, b) => a.children === b.children);
