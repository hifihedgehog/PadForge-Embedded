using System;
using System.Collections.Generic;

namespace PadForge.Engine.Common.Mapping;

/// <summary>
/// Finds the place where a formula gets too deep for its reader.
/// MappingExpression reads a formula by recursion and computes it by recursion
/// over the tree that it makes of it, both with no bound. A formula comes in
/// with a profile that somebody sent, and a stack that runs out ends the
/// program: no catch block holds it.
///
/// A long formula is no fault. For an axis with a dozen inputs that each need a
/// second button, the translation of a Steam layout writes one of some thousand
/// words and signs (ConfigTranslator.FoldMaxAbs).
/// </summary>
public static class FormulaBounds
{
    /// <summary>The most calls inside each other that a formula may take. Two
    /// thousand need less than half a megabyte of stack.</summary>
    public const int Calls = 2000;

    /// <summary>The most letters, for the memory that the tree takes.</summary>
    public const int Letters = 1_000_000;

    // The parser's calls for a part in brackets, from ParseExpression to
    // ParsePrimary.
    private const int Part = 10;

    /// <returns>The place in the text where the formula is past a bound, or
    /// null.</returns>
    public static int? Past(string formula)
    {
        if (formula.Length > Letters) return Letters;
        // Each sign takes one call more, at the most, in its own part in
        // brackets and argument: a chain of additions makes a tree as deep as
        // it has signs. What stands in brackets hangs below all signs of the
        // argument around it, those behind it too.
        var around = new Stack<(int Above, int Signs, int Inner, int Before)>();
        int above = 0, signs = 0, inner = 0, before = 0;
        for (int i = 0; i < formula.Length; i++)
        {
            switch (formula[i])
            {
                case '(' or '[':
                    around.Push((above, signs, inner, before));
                    above += Part + signs;
                    signs = inner = before = 0;
                    break;
                case ')' or ']' when around.Count > 0:
                    int deep = Part + Math.Max(before, signs + inner);
                    (above, signs, inner, before) = around.Pop();
                    inner = Math.Max(inner, deep);
                    break;
                case ',':
                    before = Math.Max(before, signs + inner);
                    signs = inner = 0;
                    break;
                case '+' or '-' or '*' or '/' or '%' or '<' or '>' or '=' or '!' or '&' or '|' or '?' or ':':
                    signs++;
                    break;
            }
            if (above + Part + signs + inner > Calls) return i;
        }
        return null;
    }
}
