import React, { useState } from 'react';
import { MessageSquare, Sparkles, Send, ArrowRight, X } from 'lucide-react';
import { refineTripAPI } from '../services/api';

const suggestedPrompts = [
  "Make Day 2 less tiring and slow-paced",
  "Reduce total cost by swapping paid activities",
  "Add more authentic local food & evening cafes",
  "Include outdoor adventure & nature photography spots",
  "Make the itinerary kid- and family-friendly"
];

const RefinementChat = ({ currentPlan, token, existingChecklist = null, weatherSnapshot = null, onRefineComplete, onClose }) => {
  const [instruction, setInstruction] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [lastSummary, setLastSummary] = useState(null);

  const handleSubmit = async (textToSubmit) => {
    const query = textToSubmit || instruction;
    if (!query.trim() || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await refineTripAPI(
        {
          existingItinerary: currentPlan,
          instruction: query.trim(),
          destination: currentPlan.destination,
          currency: currentPlan.estimatedCost?.currency || 'INR',
          maxBudget: currentPlan.maxBudget,
          existingChecklist,
          weatherSnapshot
        },
        token
      );

      if (response && response.data && response.data.itinerary) {
        setLastSummary(response.data.refinementSummary);
        if (onRefineComplete) {
          onRefineComplete({
            ...currentPlan,
            itinerary: response.data.itinerary,
            estimatedCost: response.data.estimatedCost || currentPlan.estimatedCost,
            ...(response.data.accommodationRecommendations
              ? { accommodationRecommendations: response.data.accommodationRecommendations }
              : {})
          }, {
            packingChecklist: response.data.packingChecklist || null
          });
        }
        setInstruction('');
      } else {
        throw new Error('Refinement failed to produce an updated itinerary');
      }
    } catch (err) {
      setError(err.message || 'Failed to refine trip. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="refinement-drawer-card">
      <div className="refinement-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Sparkles size={20} color="#FF6B00" />
          <div>
            <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
              Refine My Trip with AI
            </h4>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Describe changes in plain English — the backend re-optimizes activities & recalculates budget
            </span>
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="btn-icon-close" title="Close">
            <X size={18} />
          </button>
        )}
      </div>

      {lastSummary && (
        <div className="refinement-success-alert">
          <Sparkles size={14} color="#10B981" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{lastSummary}</span>
        </div>
      )}

      {error && (
        <div className="alert alert-error" style={{ margin: '0.75rem 0', fontSize: '0.85rem' }}>
          <span>{error}</span>
        </div>
      )}

      {/* Suggested Quick Prompts */}
      <div className="refinement-quick-pills">
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, alignSelf: 'center' }}>
          Suggestions:
        </span>
        {suggestedPrompts.map((promptText, idx) => (
          <button
            key={idx}
            type="button"
            className="refine-prompt-chip"
            onClick={() => handleSubmit(promptText)}
            disabled={isSubmitting}
          >
            {promptText}
          </button>
        ))}
      </div>

      {/* Chat Input Row */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
        className="refinement-form"
      >
        <input
          type="text"
          className="form-input"
          placeholder="e.g. Replace Day 1 evening with local street food and live folk music..."
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          disabled={isSubmitting}
          style={{ flex: 1, padding: '0.65rem 1rem' }}
          id="refine-chat-input"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={isSubmitting || !instruction.trim()}
          style={{ width: 'auto', padding: '0.65rem 1.25rem' }}
          id="refine-chat-submit"
        >
          {isSubmitting ? (
            <div className="spinner-small" style={{ width: '16px', height: '16px' }}></div>
          ) : (
            <>
              <Send size={16} />
              <span>Apply Refinement</span>
            </>
          )}
        </button>
      </form>
    </div>
  );
};

export default RefinementChat;
