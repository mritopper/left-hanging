import { Stage } from "@/components/Stage";
import { DAYS, REPO } from "@/lib/days";

export default function Page() {
  return (
    <main>
      <Stage />
      <section className="how" id="how">
        <h2>What it takes to make one high five</h2>
        <p className="lead">
          Every line you read while your arm was up came from a real Inngest run. Do it once, then look here for what
          your own run did.
        </p>
        <ol>
          {DAYS.map((d) => (
            <li key={d.day} id={`day-${d.day}`}>
              <b className="num">{d.day}</b>
              <div>
                <h3>{d.name}</h3>
                <p>{d.job}</p>
                <p className="proof" id={`proof-${d.day}`} />
              </div>
              <pre>{d.code}</pre>
            </li>
          ))}
        </ol>
        <footer>
          <h3>In the interest of transparency</h3>
          <p>
            The glove printer always jams once and the Department of Aim always misses twice. That is an act. Every
            line you read was still sent by a real step in a real run. The mechanical hand is not a person and never claims to be.
          </p>
          <p>
            Your video stays in your browser. What gets sent is 21 dots that outline your hand, so that the person you
            meet can see it.
          </p>
          <p>
            Made for the Inngest × CodeTV <a href="https://www.inngest.com/12-days-of-workflows">12 Days of [weird] Workflows</a>{" "}
            build-a-thon.{REPO && <> <a href={REPO}>Read the code</a>.</>}
          </p>
        </footer>
      </section>
    </main>
  );
}
