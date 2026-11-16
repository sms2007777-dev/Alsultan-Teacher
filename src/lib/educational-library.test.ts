import { describe, expect, it } from "vitest";
import { detectionSchema, validClassification, splitRegion, librarySaveIssues, libraryDraftsForKind, type DraftSheet, type LibraryDraft } from "./educational-library";
describe("library rules", () => {
  it("worksheets require grade, semester, book chapter and a known subject", () => {
    expect(validClassification("worksheet","الرياضيات",1,1,"الفصل الأول: الأعداد")).toBe(true);
    expect(validClassification("worksheet","لغتي",6,2,"الفصل الرابع")).toBe(true);
    expect(validClassification("worksheet","الرياضيات",7,1,"الفصل الأول")).toBe(false);
    expect(validClassification("worksheet","الرياضيات",3,null,"الفصل الأول")).toBe(false);
    expect(validClassification("worksheet","الرياضيات",3,3,"الفصل الأول")).toBe(false);
    expect(validClassification("worksheet",null,3,1,"الفصل الأول")).toBe(false);
    expect(validClassification("worksheet","مادة غير معروفة",3,1,"الفصل الأول")).toBe(false);
  });
  it("worksheets require the book chapter", () => {
    expect(validClassification("worksheet","الرياضيات",3,1,null)).toBe(false);
    expect(validClassification("worksheet","الرياضيات",3,1,"  ")).toBe(false);
  });
  it("strategies do not require subject, class or chapter", () => expect(validClassification("strategy",null,null,null,null)).toBe(true));
  const sheet: DraftSheet = { id:"test", title:"التعلم التعاوني", subject:null, grade:null, semester:null, chapter:null, regions:[{page:1,x:0,y:0,width:1,height:1}], thumbnail:"", selected:true };
  it("saves general strategies with a title and no classification", () => {
    expect(librarySaveIssues("strategy",[sheet])).toEqual({missingTitles:[],missingClassification:[]});
  });
  it("a missing strategy title never asks for classification", () => {
    expect(librarySaveIssues("strategy",[{...sheet,title:"  "}])).toEqual({missingTitles:[1],missingClassification:[]});
  });
  it("worksheet classification remains required", () => {
    expect(librarySaveIssues("worksheet",[sheet])).toEqual({missingTitles:[],missingClassification:[1]});
  });
  it("a worksheet without a subject is not savable even with grade, semester and chapter", () => {
    expect(librarySaveIssues("worksheet",[{...sheet,grade:4,semester:1,chapter:"الفصل الثاني"}])).toEqual({missingTitles:[],missingClassification:[1]});
    expect(librarySaveIssues("worksheet",[{...sheet,subject:"العلوم",grade:4,semester:1,chapter:"الفصل الثاني"}])).toEqual({missingTitles:[],missingClassification:[]});
  });
  it("a worksheet without a book chapter is not savable even with grade, semester and subject", () => {
    expect(librarySaveIssues("worksheet",[{...sheet,subject:"العلوم",grade:4,semester:1}])).toEqual({missingTitles:[],missingClassification:[1]});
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
    expect(detectionSchema.safeParse({cover:false,sheets:[{title:"",subject:null,grade:null,semester:null,chapter:null,x:.8,y:0,width:.5,height:1,continuation:false}]}).success).toBe(false);
  });
});
