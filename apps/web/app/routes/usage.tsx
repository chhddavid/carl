import { formatUsd } from "@carl/core";
import { usagePage } from "../../src/page-data.js";
import { servicesContext } from "../context.js";
import type { Route } from "./+types/usage.js";

const kinds = {
  topup: "Top-up",
  reserve: "Reservation",
  settle: "Settlement",
  release: "Release",
  refund: "Refund",
  grant: "Included credits granted",
  expire: "Included credits expired",
};

export function loader({ request, context }: Route.LoaderArgs) {
  return usagePage(request, context.get(servicesContext)());
}

export default function Usage({ loaderData }: Route.ComponentProps) {
  const { entries, older } = loaderData;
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
            <table>
              <thead>
                <tr>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Member</th>
                  <th scope="col">Task</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => {
                  const date = new Date(entry.createdAt).toISOString();
                  return (
                    <tr key={entry.id}>
                      <td className="when">
                        <time dateTime={date}>{date.slice(0, 16).replace("T", " ")}</time>
                      </td>
                      <td>
                        <span className={`kind ${entry.kind}`}>{kinds[entry.kind]}</span>
                      </td>
                      <td className="amount">{formatUsd(entry.amount)}</td>
                      <td className="id">{entry.memberId ?? "—"}</td>
                      <td className="id">{entry.taskId ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No transactions yet.</p>
        )}
        {older && (
          <div className="row">
            <a className="btn ghost" href={older}>
              Older
            </a>
          </div>
        )}
      </section>
    </>
  );
}
