import { Shell } from "../gallery/shell";

export default function NotFound() {
  return (
    <Shell>
      <article className="g-page">
        <header className="g-head">
          <h1>Nothing here</h1>
          <p className="g-about">This address doesn't belong to a component. All of them are on the <a href="/">overview</a> and in <a href="/llms.txt">llms.txt</a>.</p>
        </header>
      </article>
    </Shell>
  );
}
