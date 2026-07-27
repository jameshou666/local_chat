import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import { MermaidBlock } from './MermaidBlock';

interface Props {
  content: string;
}

// ReactMarkdown renders content as React elements (no dangerouslySetInnerHTML),
// so XSS via markdown is not a concern the way it was with `marked` + DOMPurify.
// Mermaid code blocks are intercepted via the `code` component below and rendered
// by MermaidBlock; all other code goes through rehype-highlight.
export function MarkdownRenderer({ content }: Props) {
  return (
    <div className="markdown-body text-sci-text text-sm leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight, rehypeKatex]}
        components={{
          code({ className, children, ...props }) {
            // Inline code (no language- class) — render as-is, styled via .markdown-body code.
            const match = /language-(\w+)/.exec(className || '');
            const lang = match?.[1];
            const text = String(children).replace(/\n$/, '');

            // Mermaid blocks: render via MermaidBlock instead of highlight.
            if (lang === 'mermaid') {
              return <MermaidBlock code={text} />;
            }

            // Block code (highlighted by rehype-highlight) — keep the highlighted markup.
            if (lang) {
              return (
                <code className={className} {...props}>
                  {children}
                </code>
              );
            }

            // Inline code.
            return (
              <code {...props}>{children}</code>
            );
          },
          pre({ children }) {
            // rehype-highlight wraps block code in <pre><code class="language-x hljs">...</code></pre>.
            // Keep the <pre> wrapper so .markdown-body pre styling applies.
            return <pre>{children}</pre>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
