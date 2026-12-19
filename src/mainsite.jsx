import './mainsite.css';

export default function Mainsite() {
  return (
    <div id="top">
      <div className="hero-backdrop">
        <nav id="nav">
          <a className="nav-brand" href="#top">
            <img src="/logo.svg" alt="Frostline Logo" width="28" height="28" />
            <span>Frostline</span>
          </a>
          <div className="nav-links">
          </div>
        </nav>

        <header className="hero-container">
          <h1 className="header">
            Peer-to-peer distress messaging prototype
          </h1>
          <p className="subhero">
            Buddy messaging and optional GPS sharing for the Winterfest demo.
          </p>

          <a className="launch-btn" href="/app">
            Launch Frostline App
          </a>
          <span className="pwa-note">
            To install, open <strong>/app</strong> and use your browser’s Install App or Add to Home Screen option when available.
          </span>
        </header>
      </div>

      <main className="container">
        <section id="protocol" className="two-col">
          <div>
            <h2>How Frostline connects</h2>
            <p>
              Frostline uses WebRTC and online signaling to connect peers. Shared distress alerts carry status codes.
              You can choose to share a fresh GPS fix with a linked buddy.
            </p>

            <table className="opcode-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Channel</th>
                  <th>Meaning</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="mono-code">201</td>
                  <td>Buddies + SAR</td>
                  <td>SOS / Trapped</td>
                </tr>
                <tr>
                  <td className="mono-code">202</td>
                  <td>Buddies + SAR</td>
                  <td>Medical Help</td>
                </tr>
                <tr>
                  <td className="mono-code">203</td>
                  <td>Buddies + SAR</td>
                  <td>Stranded / Low Battery</td>
                </tr>
                <tr>
                  <td className="mono-code">204</td>
                  <td>Buddies Only</td>
                  <td>Safe / Found</td>
                </tr>
                <tr>
                  <td className="mono-code">801</td>
                  <td>SAR → Skier</td>
                  <td>On search for [UUID]</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div id="testing">
            <h2>Judge demo instructions</h2>
            <p>
              Open <strong>/app</strong> in two browser tabs or two phones, share your five-digit ID (e.g. <code>FL-12345</code>), and click{' '}
              <strong>LINK</strong>. To unlock <strong>Rescue Mode</strong>, enter the dispatch PIN below:
            </p>
            <div className="pin-box">HACKSTEADWINTER26</div>

            <ul className="limits-list">
              <li>
                <strong>Requirements:</strong> Browsers require an initial signaling exchange (via internet or a shared local Wi-Fi hotspot) to establish the direct WebRTC peer pipe.
              </li>
              <li>
                <strong>GPS Permissions:</strong> Hardware GNSS coordinates require HTTPS and explicit browser location permission; otherwise, coordinates default to <code>0.0000</code>.
              </li>
              
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
