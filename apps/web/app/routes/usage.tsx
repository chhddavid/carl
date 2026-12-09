import { usagePage } from "../../src/page-data.js";
import { servicesContext } from "../context.js";
import type { Route } from "./+types/usage.js";

export function loader({ request, context }: Route.LoaderArgs) {
  return usagePage(request, context.get(servicesContext)());
}

export default function Usage({ loaderData }: Route.ComponentProps) {
  const { entries, older, newer } = loaderData;
  return (
    <>
      <title>Usage history | Carl</title>
      <div className="card-head">
        <h1 id="usage-title">Usage history</h1>
        <a className="linkbtn" href="/app">
          Back to credits
        </a>
      </div>
      <section className="card" aria-labelledby="usage-title">
        {entries.length ? (
          <div className="table-scroll" role="region" aria-labelledby="usage-title" tabIndex={0}>
            <table className="usage">
              <thead>
                <tr>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">Activity</th>
                  <th scope="col" className="amount">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const date = new Date(entry.createdAt).toISOString();
                  return (
                    <tr key={entry.id}>
                      <td className="when">
                        <time dateTime={date}>
                          {date.slice(0, 10)} <span>{date.slice(11, 16)}</span>
                        </time>
                      </td>
                      <td>
                        <span className={`kind ${entry.kind}`}>{entry.label}</span>
                      </td>
                      <td className="amount" title={entry.exact}>
                        {entry.amount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No transactions yet.</p>
        )}
        {(newer ?? older) && (
          <nav className="row spread" aria-label="Usage history pages">
            {newer ? (
              <a className="btn ghost" href={newer}>
                Newer
              </a>
            ) : (
              <span />
            )}
            {older && (
              <a className="btn ghost" href={older}>
                Older
              </a>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
