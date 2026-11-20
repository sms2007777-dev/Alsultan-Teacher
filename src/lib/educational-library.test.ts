import { describe, expect, it } from "vitest";
import { detectionSchema, validClassification, splitRegion, librarySaveIssues, libraryDraftsForKind, libraryReadingPages, libraryProcessingPages, worksheetSelectionReady, type DraftSheet, type LibraryDraft } from "./educational-library";
describe("library rules", () => {
  it("worksheets require one of six grades, one of two semesters and a known subject", () => {
    expect(validClassification("worksheet","الرياضيات",1,1)).toBe(true);
    expect(validClassification("worksheet","لغتي",6,2)).toBe(true);
    expect(validClassification("worksheet","الرياضيات",7,1)).toBe(false);
    expect(validClassification("worksheet","الرياضيات",3,null)).toBe(false);
    expect(validClassification("worksheet","الرياضيات",3,3)).toBe(false);
    expect(validClassification("worksheet",null,3,1)).toBe(false);
    expect(validClassification("worksheet","مادة غير معروفة",3,1)).toBe(false);
  });
  it("strategies do not require subject or class", () => expect(validClassification("strategy",null,null,null)).toBe(true));
  const sheet: DraftSheet = { id:"test", title:"التعلم التعاوني", subject:null, grade:null, semester:null, regions:[{page:1,x:0,y:0,width:1,height:1}], thumbnail:"", selected:true };
  it("local splitting retains manual and saved pages even without titles", () => {
    const draft = {processed:0,total:3,sheets:[{...sheet,title:""},{...sheet,id:"saved",saved:true,regions:[{page:2,x:0,y:0,width:1,height:1}]}]} as LibraryDraft;
    expect(libraryProcessingPages(draft,"local")).toEqual([3]);
    expect(libraryProcessingPages({...draft,total:2},"local")).toEqual([]);
    expect(libraryProcessingPages(draft,"smart")).toEqual([1,2,3]);
  });
  it("only shows worksheets after grade, semester and subject are selected",()=>{
    expect(worksheetSelectionReady(1,1,null)).toBe(false);
    expect(worksheetSelectionReady(1,null,"الرياضيات")).toBe(false);
    expect(worksheetSelectionReady(null,1,"الرياضيات")).toBe(false);
    expect(worksheetSelectionReady(1,1,"الرياضيات")).toBe(true);
  });
  it("collects failed legacy pages and remaining pages for one bulk reading",()=>{
    const draft={processed:2,total:4,sheets:[sheet,{...sheet,id:"failed",title:"",regions:[{page:2,x:0,y:0,width:1,height:1}]}]} as LibraryDraft;
    expect(libraryReadingPages(draft)).toEqual([2,3,4]);
    expect(libraryReadingPages({...draft,sheets:[sheet]})).toEqual([3,4]);
    expect(libraryReadingPages({...draft,processed:4,sheets:[{...sheet,title:"",saved:true}]})).toEqual([]);
  });
  it("saves general strategies with a title and no classification", () => {
    expect(librarySaveIssues("strategy",[sheet])).toEqual({missingTitles:[],missingClassification:[]});
  });
  it("a missing strategy title never asks for classification", () => {
    expect(librarySaveIssues("strategy",[{...sheet,title:"  "}])).toEqual({missingTitles:[1],missingClassification:[]});
  });
  it("worksheet classification remains required", () => {
    expect(librarySaveIssues("worksheet",[sheet])).toEqual({missingTitles:[],missingClassification:[1]});
  });
  it("a worksheet without a subject is not savable even with grade and semester", () => {
    expect(librarySaveIssues("worksheet",[{...sheet,grade:4,semester:1}])).toEqual({missingTitles:[],missingClassification:[1]});
    expect(librarySaveIssues("worksheet",[{...sheet,subject:"العلوم",grade:4,semester:1}])).toEqual({missingTitles:[],missingClassification:[]});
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
    expect(detectionSchema.safeParse({cover:false,sheets:[{title:"",subject:null,grade:null,semester:null,x:.8,y:0,width:.5,height:1,continuation:false}]}).success).toBe(false);
  });
});
