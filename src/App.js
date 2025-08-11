import React, { Component } from "react";
import { FingerprintSdk } from "./fingerprint_reader/api/sdk_mod";
import "./app.css";

const API_BASE = "http://localhost:5113";

class App extends Component {
  constructor(props) {
    super(props);
    this.state = {
      deviceId: "",
      imgSrc: null,
      saving: false,
      externalUserId: "user-123",
      position: 1,
      Fingerprint: null,

      verifying: false,
      threshold: 40,
      verifyMatch: null,
      verifyScore: null,
      verifyMsg: "",
    };

    this.clearImage = this.clearImage.bind(this);
    this.startCapturing = this.startCapturing.bind(this);
    this.stopCapturing = this.stopCapturing.bind(this);
    this.getInfo = this.getInfo.bind(this);
    this.onImageDownload = this.onImageDownload.bind(this);
    this.onSaveToServer = this.onSaveToServer.bind(this);
    this.onVerify = this.onVerify.bind(this);
  }

  componentDidMount() {
    window.samplesAcquired = (s) => {
      try {
        console.log("[samplesAcquired] raw:", s);
        const payload = typeof s === "string" ? JSON.parse(s) : s;
        const samplesArr = Array.isArray(payload.samples)
          ? payload.samples
          : JSON.parse(payload.samples);

        const toStdB64 = function (u) {
          return u.replace(/-/g, "+").replace(/_/g, "/");
        };
        const b64 = toStdB64(samplesArr[0]);
        const dataUrl = "data:image/png;base64," + b64;

        localStorage.setItem("imageSrc", dataUrl);
        this.setState({ imgSrc: dataUrl });

        const vDiv = document.getElementById("imagediv");
        if (vDiv) {
          vDiv.innerHTML = "";
          const image = document.createElement("img");
          image.id = "image";
          image.src = dataUrl;
          vDiv.appendChild(image);
        }
      } catch (err) {
        console.error("samplesAcquired parse error", err);
      }
    };

    const Fingerprint = new FingerprintSdk();
    this.setState({ Fingerprint }, () => {
      this.state.Fingerprint.getDeviceList().then(
        (devices) => {
          const first =
            Array.isArray(devices) && devices.length ? devices[0] : "";
          this.setState({ deviceId: first });
        },
        (error) => console.log("[getDeviceList] error:", error)
      );
    });
  }

  clearImage() {
    const vDiv = document.getElementById("imagediv");
    if (vDiv) vDiv.innerHTML = "";
    localStorage.setItem("imageSrc", "");
    this.setState({
      imgSrc: null,
      verifyMsg: "",
      verifyMatch: null,
      verifyScore: null,
    });
  }

  startCapturing() {
    console.log("[start] starting capture");
    if (this.state.Fingerprint) {
      this.state.Fingerprint.startCapture();
    }
  }

  stopCapturing() {
    console.log("[stop] stopping capture");
    if (this.state.Fingerprint) {
      this.state.Fingerprint.stopCapture();
    }
  }

  getInfo() {
    if (!this.state.Fingerprint) return;
    this.state.Fingerprint.getDeviceList().then(
      (devices) => {
        const first =
          Array.isArray(devices) && devices.length ? devices[0] : "";
        this.setState({ deviceId: first });
      },
      (error) => console.log("[getDeviceList] error:", error)
    );
    console.log("[info] sdk:", this.state.Fingerprint);
  }

  onImageDownload() {
    const dataUrl = this.state.imgSrc || localStorage.getItem("imageSrc");
    if (!dataUrl) {
      alert("No image to download");
      return;
    }
    if (this.state.Fingerprint) this.state.Fingerprint.stopCapture();
    downloadURI(dataUrl, "huella.png", "image/png");
  }

  async onSaveToServer() {
    const { externalUserId, position } = this.state;
    const dataUrl = this.state.imgSrc || localStorage.getItem("imageSrc");
    if (!dataUrl) {
      alert("Capture a fingerprint first");
      return;
    }
    const base64 = dataUrl.split(",")[1];

    this.setState({ saving: true });
    try {
      const resp = await fetch(`${API_BASE}/api/fingerprints`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ externalUserId, position, base64 }),
      });
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(text || resp.statusText);
      }
      const saved = await resp.json();
      console.log("Saved:", saved);
      alert("Fingerprint saved!");
    } catch (err) {
      console.error(err);
      alert("Save failed: " + (err.message || err));
    } finally {
      this.setState({ saving: false });
    }
  }

  async onVerify() {
    const { externalUserId, position, threshold } = this.state;
    const dataUrl = this.state.imgSrc || localStorage.getItem("imageSrc");
    if (!dataUrl) {
      alert("Capture a fingerprint first");
      return;
    }
    const liveBase64 = dataUrl.split(",")[1];

    this.setState({
      verifying: true,
      verifyMsg: "",
      verifyMatch: null,
      verifyScore: null,
    });
    try {
      const resp = await fetch(`${API_BASE}/api/fingerprints/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalUserId,
          position,
          liveBase64,
          threshold,
        }),
      });

      const text = await resp.text();
      let json = {};
      try {
        json = text ? JSON.parse(text) : {};
      } catch (e) {}

      if (!resp.ok) {
        this.setState({
          verifyMatch: null,
          verifyScore: null,
          verifyMsg:
            json && (json.title || json.message)
              ? json.title || json.message
              : text || "Verify failed",
        });
        return;
      }

      const scoreNum = typeof json.score === "number" ? json.score : null;
      this.setState({
        verifyMatch: !!json.match,
        verifyScore: scoreNum,
        verifyMsg: json.match
          ? "MATCH (score=" +
            (scoreNum != null ? scoreNum.toFixed(1) : "?") +
            " / threshold=" +
            json.thresholdUsed +
            ")"
          : "NO MATCH (score=" +
            (scoreNum != null ? scoreNum.toFixed(1) : "?") +
            " / threshold=" +
            json.thresholdUsed +
            ")",
      });
    } catch (err) {
      this.setState({
        verifyMatch: null,
        verifyScore: null,
        verifyMsg: err && err.message ? err.message : "Network error",
      });
    } finally {
      this.setState({ verifying: false });
    }
  }

  render() {
    const { deviceId, imgSrc, saving, externalUserId, position } = this.state;
    const { verifying, threshold, verifyMsg, verifyMatch, verifyScore } =
      this.state;

    const connected = deviceId
      ? "Device Connection :" + deviceId
      : "No Device Connection";

    const isReady = !!(imgSrc || localStorage.getItem("imageSrc"));

    return (
      <div className="App">
        <h1>Fingerprint reader</h1>
        <h2>{connected}</h2>

        <div
          style={{ display: "grid", gap: 8, maxWidth: 360, marginBottom: 12 }}
        >
          <label>
            External User Id:&nbsp;
            <input
              value={externalUserId}
              onChange={(e) =>
                this.setState({ externalUserId: e.target.value })
              }
            />
          </label>

          <label>
            Position:&nbsp;
            <select
              value={position}
              onChange={(e) =>
                this.setState({ position: Number(e.target.value) })
              }
            >
              <option value={1}>RightThumb</option>
              <option value={2}>RightIndex</option>
              <option value={3}>RightMiddle</option>
              <option value={4}>RightRing</option>
              <option value={5}>RightLittle</option>
              <option value={6}>LeftThumb</option>
              <option value={7}>LeftIndex</option>
              <option value={8}>LeftMiddle</option>
              <option value={9}>LeftRing</option>
              <option value={10}>LeftLittle</option>
            </select>
          </label>

          <label>
            Threshold:&nbsp;
            <input
              type="number"
              min="0"
              step="1"
              value={threshold}
              onChange={(e) =>
                this.setState({ threshold: Number(e.target.value) })
              }
              style={{ width: 100 }}
            />
          </label>
        </div>

        <button id="clear" onClick={this.clearImage}>
          Clear
        </button>
        <button id="start" onClick={this.startCapturing}>
          Start
        </button>
        <button id="stop" onClick={this.stopCapturing}>
          Stop
        </button>
        <button id="getInfo" onClick={this.getInfo}>
          Get Info
        </button>

        <input
          type="button"
          className="btn btn-primary"
          id="saveImagePng"
          value="Export"
          onClick={this.onImageDownload}
        />

        <button onClick={this.onSaveToServer} disabled={!isReady || saving}>
          {saving ? "saving..." : "Save"}
        </button>

        <button
          onClick={this.onVerify}
          disabled={!isReady || verifying}
          style={{ marginLeft: 8 }}
        >
          {verifying ? "verifying..." : "Verify"}
        </button>

        <div style={{ marginTop: 8, minHeight: 24 }}>
          {verifyMsg && (
            <span style={{ fontFamily: "monospace" }}>{verifyMsg}</span>
          )}
          {!verifyMsg && verifyMatch !== null && (
            <span style={{ fontFamily: "monospace" }}>
              {verifyMatch ? "MATCH" : "NO MATCH"}
              {verifyScore != null ? " (score=" + verifyScore + ")" : ""}
            </span>
          )}
        </div>

        <div id="imagediv" style={{ marginTop: 12 }} />
      </div>
    );
  }
}

export default App;

function downloadURI(uri, name, dataURIType) {
  if (IeVersionInfo() > 0) {
    const blob = dataURItoBlob(uri, dataURIType);
    window.navigator.msSaveOrOpenBlob(blob, name);
  } else {
    const save = document.createElement("a");
    save.href = uri;
    save.download = name;
    const event = document.createEvent("MouseEvents");
    event.initMouseEvent(
      "click",
      true,
      false,
      window,
      0,
      0,
      0,
      0,
      0,
      false,
      false,
      false,
      false,
      0,
      null
    );
    save.dispatchEvent(event);
  }
}

function dataURItoBlob(dataURI, dataURIType) {
  const binary = atob(dataURI.split(",")[1]);
  const array = [];
  for (let i = 0; i < binary.length; i++) array.push(binary.charCodeAt(i));
  return new Blob([new Uint8Array(array)], { type: dataURIType });
}

function IeVersionInfo() {
  const sAgent = window.navigator.userAgent;
  const IEVersion = sAgent.indexOf("MSIE");
  if (IEVersion > 0)
    return parseInt(
      sAgent.substring(IEVersion + 5, sAgent.indexOf(".", IEVersion)),
      10
    );
  else if (!!navigator.userAgent.match(/Trident\/7\./)) return 11;
  else if (document.documentMode || /Edge/.test(navigator.userAgent)) return 12;
  else return 0;
}
