import { formatUsd } from "@carl/core";
import { receiptLines } from "@carl/slack";
import { usagePage } from "../../src/page-data.js";
import { servicesContext } from "../context.js";
import type { Route } from "./+types/usage.js";

const kinds = {
  topup: "Top-up",
  grant: "Monthly credits",
  expire: "Monthly credits expired",
  refund: "Refund",
};

export function loader({ request, context }: Route.LoaderArgs) {
  return usagePage(request, context.get(servicesContext)());
}

export default function Usage({ loaderData }: Route.ComponentProps) {
  const { items, older, newer } = loaderData;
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
        {items.length ? (
          <div className="table-scroll" role="region" aria-labelledby="usage-title" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">What</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const date = new Date(item.at).toISOString();
                  const receipt = item.type === "task" ? receiptLines(item.receipt) : undefined;
                  const plain = item.type === "task" ? undefined : item;
                  return (
                    <tr key={`${item.type}-${item.id}`}>
                      <td className="when">
                        <time dateTime={date}>{date.slice(0, 16).replace("T", " ")}</time>
                      </td>
                      <td>
                        {receipt ? (
                          <>
                            <span className="kind task">Task</span>
                            <dl className="receipt">
                              {receipt.lines.map(({ label, value }) => (
                                <div key={label}>
                                  <dt>{label}</dt>
                                  <dd>{value}</dd>
                                </div>
                              ))}
                            </dl>
                          </>
                        ) : (
                          plain && <span className={`kind ${plain.type}`}>{kinds[plain.type]}</span>
                        )}
                      </td>
                      <td className="amount">
                        {receipt ? (
                          <>
                            <span className="sr-only">{receipt.total.label}: </span>
                            {receipt.total.value}
                          </>
                        ) : (
                          plain && formatUsd(plain.amount)
                        )}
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
          <div className="row">
            {newer && (
              <a className="btn ghost" href={newer}>
                Newer
              </a>
            )}
            {older && (
              <a className="btn ghost" href={older}>
                Older
              </a>
            )}
          </div>
        )}
      </section>
    </>
  );
}
