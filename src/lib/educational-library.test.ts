import { describe, expect, it } from "vitest";
import { detectionSchema, validClassification, splitRegion, librarySaveIssues, libraryDraftsForKind, type DraftSheet, type LibraryDraft } from "./educational-library";
describe("library rules", () => {
  it("worksheets require one of six grades and one of two semesters", () => {
    expect(validClassification("worksheet",1,1)).toBe(true);
    expect(validClassification("worksheet",6,2)).toBe(true);
    expect(validClassification("worksheet",7,1)).toBe(false);
    expect(validClassification("worksheet",3,null)).toBe(false);
    expect(validClassification("worksheet",3,3)).toBe(false);
  });
  it("strategies do not require class", () => expect(validClassification("strategy",null,null)).toBe(true));
  const sheet: DraftSheet = { id:"test", title:"التعلم التعاوني", grade:null, semester:null, regions:[{page:1,x:0,y:0,width:1,height:1}], thumbnail:"", selected:true };
  it("saves general strategies with a title and no grade or semester", () => {
    expect(librarySaveIssues("strategy",[sheet])).toEqual({missingTitles:[],missingClassification:[]});
  });
  it("a missing strategy title never asks for grade or semester", () => {
    expect(librarySaveIssues("strategy",[{...sheet,title:"  "}])).toEqual({missingTitles:[1],missingClassification:[]});
  });
  it("worksheet classification remains required", () => {
    expect(librarySaveIssues("worksheet",[sheet])).toEqual({missingTitles:[],missingClassification:[1]});
  });
  it("keeps worksheet reviews out of the strategies section", () => {
    const drafts = [{id:"general",kind:"strategy"},{id:"graded",kind:"worksheet"}] as LibraryDraft[];
    expect(libraryDraftsForKind(drafts,"strategy").map(d=>d.id)).toEqual(["general"]);
    expect(libraryDraftsForKind(drafts,"worksheet").map(d=>d.id)).toEqual(["graded"]);
  });
  it("multiple sheets can occupy one page without losing coverage", () => {
    const [a,b] = splitRegion({page:1,x:0,y:0,width:1,height:1},"horizontal");
    expect(a.height).toBe(.5); expect(b.y).toBe(.5); expect(b.y+b.height).toBe(1);
  });
  it("recognizes covers and prevents crop outside page", () => {
    expect(detectionSchema.parse({cover:true,sheets:[]}).sheets).toEqual([]);
    expect(detectionSchema.safeParse({cover:false,sheets:[{title:"",grade:null,semester:null,x:.8,y:0,width:.5,height:1,continuation:false}]}).success).toBe(false);
  });
});