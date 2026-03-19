/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export async function explainRepo(repoName: string, description: string, readme: string): Promise<string> {
  const prompt = `
    Explain the purpose and key features of the GitHub repository "${repoName}".
    
    Description: ${description || 'No description provided.'}
    
    README Snippet (first 1000 chars):
    ${readme.substring(0, 1000)}
    
    Provide a concise, professional explanation of what this project does, its primary use case, and its significance.
    Keep it under 150 words.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text || "No explanation available.";
  } catch (error) {
    console.error("Gemini error:", error);
    return "Failed to generate AI explanation.";
  }
}

export async function explainFileOrFolder(repoName: string, path: string, type: 'blob' | 'tree'): Promise<string> {
  const prompt = `
    In the context of the GitHub repository "${repoName}", explain the likely purpose of the following ${type === 'tree' ? 'folder' : 'file'}:
    
    Path: ${path}
    
    Provide a very concise (under 50 words) technical summary of what this ${type === 'tree' ? 'directory' : 'file'} likely contains or handles based on its name and location in the project structure.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text || "No summary available.";
  } catch (error) {
    console.error("Gemini error:", error);
    return "Failed to generate summary.";
  }
}
