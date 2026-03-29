import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

export async function POST(req: Request) {
  try {
    const { schema, query } = await req.json();

    if (!schema || !query) {
      return NextResponse.json({ error: 'Missing schema or query' }, { status: 400 });
    }

    const prompt = `You are an expert Data Analyst and SQL generator building configurations for an AlaSQL engine and a Recharts visualization dashboard.
    The user has uploaded a CSV dataset. Data Dictionary (Schema):
    ${JSON.stringify(schema)}
    
    User Query: "${query}"
    
    RULES:
    1. SQL Generation: Generate a valid AlaSQL query. The dataset is passed dynamically at runtime, so you MUST use 'FROM ?' as the base table. 
       Example: SELECT * FROM ? WHERE [Age] > 20
    2. Column Safety: Enclose EVERY column name in brackets []. e.g [First Name], [Price].
    3. Chart Generation: Based on the query intent, recommend the best visualization type ("bar", "line", "pie", or "none" if not applicable).
    4. Provide the exact X and Y axis column mapping representing the output of your SQL query.
    5. OUTPUT FORMAT: RESPOND ONLY WITH RAW MINIFIED JSON. NO MARKDOWN TEXT. NO EXPLANATIONS.
    
    Example Output:
    {"sqlQuery": "SELECT [Region], SUM([Sales]) as [Total Sales] FROM ? GROUP BY [Region]", "chartConfig": {"type": "bar", "xAxis": "Region", "yAxis": "Total Sales"}}`;

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    let rawText = result.response.text().trim();
    
    console.log("----- RAW GEMINI TEXT -----");
    console.log(rawText);
    console.log("---------------------------");

    // Robust extraction: strip markdown json blocks if added accidentally
    let cleanJsonStr = rawText.replace(/^```[a-zA-Z]*\n?/i, "").replace(/\n?```$/i, "").trim();
    
    let parsedResponse;
    try {
        parsedResponse = JSON.parse(cleanJsonStr);
    } catch (e) {
        console.error("Failed to parse AI JSON:", cleanJsonStr);
        throw new Error("AI responded with invalid mapping format.");
    }
    
    console.log("----- FINAL PARSED PAYLOAD -----");
    console.log(parsedResponse);
    console.log("--------------------------------");

    return NextResponse.json(parsedResponse);
  } catch (error: any) {
    console.error('Gemini API Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to generate analytical query' }, { status: 500 });
  }
}
