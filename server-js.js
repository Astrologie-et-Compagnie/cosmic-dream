const express = require("express");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const DREAMS_FILE = path.join(__dirname, "dreams.json");

app.use(express.json());
app.use(express.static(__dirname));

// Load dreams from file
function loadDreams() {
  if (!fs.existsSync(DREAMS_FILE)) return [];
  try { return JSON.parse(fs.readFileSync(DREAMS_FILE, "utf8")); }
  catch(e) { return []; }
}

// Save dreams to file
function saveDreams(dreams) {
  fs.writeFileSync(DREAMS_FILE, JSON.stringify(dreams, null, 2));
}

// POST /api/interpret — call Anthropic and save dream
app.post("/api/interpret", async function(req, res) {
  var body = req.body;
  var dream = body.dream;
  var moon = body.moon;
  var mercuryContext = body.mercuryContext;
  var mercuryPhase = body.mercuryPhase;
  var mercurySign = body.mercurySign;

  if (!dream || !moon) {
    return res.status(400).json({ error: "Missing dream or moon sign" });
  }

  var prompt = "You are a compassionate dream interpreter combining Jungian depth psychology with humanistic astrology. ";
  prompt += "Dream: " + dream + ". ";
  prompt += "Moon Sign today: " + moon + ". ";
  prompt += "Mercury context: " + mercuryContext + ". ";
  prompt += "Respond ONLY with valid JSON (no markdown, no backticks) with these exact keys: ";
  prompt += "mainThemes (array of 3 strings), ";
  prompt += "emotionalTone (string), ";
  prompt += "symbols (array of 3 objects each with symbol and meaning keys), ";
  prompt += "moonInfluence (object with energy, dreamConnection, ritual keys), ";
  prompt += "mercuryInfluence (object with energy, dreamConnection, ritual keys), ";
  prompt += "personalInsight (string), ";
  prompt += "guidance (string).";

  try {
    var response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1200,
        messages: [{ role: "user", content: prompt }]
      })
    });

    var data = await response.json();
    var text = data.content.map(function(c) { return c.text || ""; }).join("");
    text = text.replace(/```json/g, "").replace(/```/g, "").trim();
    var interpretation = JSON.parse(text);

    // Save to journal
    var dreams = loadDreams();
    var entry = {
      id: Date.now(),
      date: new Date().toISOString(),
      dream: dream,
      moon: moon,
      mercuryPhase: mercuryPhase || "direct",
      mercurySign: mercurySign || null,
      interpretation: interpretation
    };
    dreams.unshift(entry);
    saveDreams(dreams);

    res.json({ interpretation: interpretation, entry: entry });

  } catch(e) {
    console.error(e);
    res.status(500).json({ error: "Interpretation failed. Please try again." });
  }
});

// GET /api/dreams — return saved dreams
app.get("/api/dreams", function(req, res) {
  res.json(loadDreams());
});

// GET /api/patterns — detect patterns across saved dreams
app.get("/api/patterns", function(req, res) {
  var dreams = loadDreams();
  if (dreams.length < 2) {
    return res.json({ message: "Save at least 2 dreams to detect patterns.", patterns: [] });
  }

  // Count moon signs
  var moonCounts = {};
  dreams.forEach(function(d) {
    moonCounts[d.moon] = (moonCounts[d.moon] || 0) + 1;
  });

  // Count mercury phases
  var mercuryCounts = {};
  dreams.forEach(function(d) {
    var key = d.mercuryPhase || "direct";
    mercuryCounts[key] = (mercuryCounts[key] || 0) + 1;
  });

  // Count recurring symbols
  var symbolCounts = {};
  dreams.forEach(function(d) {
    if (d.interpretation && d.interpretation.symbols) {
      d.interpretation.symbols.forEach(function(s) {
        var name = s.symbol.toLowerCase();
        symbolCounts[name] = (symbolCounts[name] || 0) + 1;
      });
    }
  });

  // Count emotional tones (keywords)
  var toneCounts = {};
  var toneKeywords = ["fear", "joy", "anxiety", "peace", "sadness", "love", "anger", "confusion", "clarity", "grief", "hope", "longing"];
  dreams.forEach(function(d) {
    if (d.interpretation && d.interpretation.emotionalTone) {
      var tone = d.interpretation.emotionalTone.toLowerCase();
      toneKeywords.forEach(function(kw) {
        if (tone.indexOf(kw) !== -1) {
          toneCounts[kw] = (toneCounts[kw] || 0) + 1;
        }
      });
    }
  });

  // Top moon sign
  var topMoon = Object.keys(moonCounts).sort(function(a,b) { return moonCounts[b] - moonCounts[a]; })[0];

  // Recurring symbols (appeared more than once)
  var recurringSymbols = Object.keys(symbolCounts).filter(function(s) { return symbolCounts[s] > 1; });

  // Top emotional tones
  var topTones = Object.keys(toneCounts).sort(function(a,b) { return toneCounts[b] - toneCounts[a]; }).slice(0, 3);

  // Mercury retrograde dreams
  var rxDreams = dreams.filter(function(d) { return d.mercuryPhase === "retrograde"; }).length;

  res.json({
    totalDreams: dreams.length,
    topMoonSign: topMoon,
    moonCounts: moonCounts,
    recurringSymbols: recurringSymbols,
    topEmotionalTones: topTones,
    mercuryRetrogradeDreams: rxDreams,
    patterns: [
      topMoon ? "You dream most often under a " + topMoon + " Moon." : null,
      recurringSymbols.length > 0 ? "Recurring symbols in your dreams: " + recurringSymbols.join(", ") + "." : null,
      topTones.length > 0 ? "Your dreams carry frequent emotional themes of: " + topTones.join(", ") + "." : null,
      rxDreams > 0 ? rxDreams + " of your dreams occurred during Mercury retrograde." : null
    ].filter(Boolean)
  });
});

app.listen(PORT, function() {
  console.log("Cosmic Dream Interpreter running on port " + PORT);
});
